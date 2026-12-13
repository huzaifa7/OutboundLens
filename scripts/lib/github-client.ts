import type { CommandRunner } from './command-runner.ts';
import type { RulesetPayload } from './governance-spec.ts';

/** A failed GitHub API call. `status` is the HTTP status, or null when no response was received. */
export class GitHubApiError extends Error {
  override readonly name = 'GitHubApiError';
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

export interface AuthStatus {
  authenticated: boolean;
  /** The token scopes, or null when gh does not report them (e.g. a fine-grained GH_TOKEN). */
  scopes: string[] | null;
}

export type OwnerPermission =
  { kind: 'user' } | { kind: 'org'; canCreate: boolean } | { kind: 'not-found' };

export interface RepositoryInfo {
  visibility: string;
  defaultBranch: string;
  licence: string | null;
  cloneUrl: string;
  secretScanning: boolean;
  secretScanningPushProtection: boolean;
}

export interface RulesetSummary {
  id: number;
  name: string;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function statusOf(value: unknown): boolean {
  return asRecord(value)['status'] === 'enabled';
}

/** Thin typed wrapper over `gh` (research R13). Every API call names its HTTP method explicitly. */
export class GitHubClient {
  private readonly runner: CommandRunner;

  constructor(runner: CommandRunner) {
    this.runner = runner;
  }

  private async request(method: Method, path: string, body?: unknown): Promise<string> {
    const args = ['api', '--method', method, path];
    if (body !== undefined) args.push('--input', '-');
    const result = await this.runner.run(
      'gh',
      args,
      body === undefined ? {} : { input: JSON.stringify(body) },
    );
    if (result.kind === 'not-found') {
      throw new GitHubApiError('The GitHub CLI (gh) is not installed', null);
    }
    if (result.exitCode !== 0) {
      const detail = (result.stderr || result.stdout).trim();
      const status = /\(HTTP (\d{3})\)/.exec(detail)?.[1];
      throw new GitHubApiError(
        `${method} ${path} failed: ${detail || `exit code ${String(result.exitCode)}`}`,
        status === undefined ? null : Number(status),
      );
    }
    return result.stdout;
  }

  private async requestJson(method: Method, path: string, body?: unknown): Promise<unknown> {
    const text = await this.request(method, path, body);
    if (text.trim() === '') return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new GitHubApiError(`${method} ${path} returned a response that is not JSON`, null);
    }
  }

  /** Returns undefined instead of throwing when the resource does not exist (HTTP 404). */
  private async getOrUndefined(path: string): Promise<unknown> {
    try {
      return (await this.requestJson('GET', path)) ?? {};
    } catch (error) {
      if (error instanceof GitHubApiError && error.status === 404) return undefined;
      throw error;
    }
  }

  async isInstalled(): Promise<boolean> {
    const result = await this.runner.run('gh', ['--version']);
    return result.kind === 'completed' && result.exitCode === 0;
  }

  async authStatus(): Promise<AuthStatus> {
    const result = await this.runner.run('gh', ['auth', 'status', '--hostname', 'github.com']);
    if (result.kind !== 'completed' || result.exitCode !== 0) {
      return { authenticated: false, scopes: null };
    }
    const text = `${result.stdout}\n${result.stderr}`;
    const authenticated = /Logged in to github\.com/i.test(text);
    const scopeLine = /Token scopes:\s*(.*)$/im.exec(text)?.[1];
    const scopes =
      scopeLine === undefined
        ? null
        : scopeLine
            .split(',')
            .map((s) => s.trim().replace(/^'|'$/g, ''))
            .filter((s) => s !== '');
    return { authenticated, scopes };
  }

  async currentUser(): Promise<{ login: string; id: number }> {
    const user = asRecord(await this.requestJson('GET', 'user'));
    return { login: String(user['login']), id: Number(user['id']) };
  }

  /** Whether `owner` is a valid owner for a new repository (FR-002). */
  async ownerPermission(owner: string, login: string): Promise<OwnerPermission> {
    if (owner.toLowerCase() === login.toLowerCase()) return { kind: 'user' };
    const org = await this.getOrUndefined(`orgs/${owner}`);
    if (org === undefined) return { kind: 'not-found' };
    const membership = await this.getOrUndefined(`user/memberships/orgs/${owner}`);
    if (membership === undefined) return { kind: 'org', canCreate: false };
    const m = asRecord(membership);
    if (m['state'] !== 'active') return { kind: 'org', canCreate: false };
    if (m['role'] === 'admin') return { kind: 'org', canCreate: true };
    return {
      kind: 'org',
      canCreate: asRecord(org)['members_can_create_public_repositories'] === true,
    };
  }

  async getRepository(owner: string, name: string): Promise<RepositoryInfo | null> {
    const repo = await this.getOrUndefined(`repos/${owner}/${name}`);
    if (repo === undefined) return null;
    const r = asRecord(repo);
    const security = asRecord(r['security_and_analysis']);
    const licence = asRecord(r['license'])['key'];
    return {
      visibility: String(r['visibility']),
      defaultBranch: String(r['default_branch']),
      licence: typeof licence === 'string' ? licence : null,
      cloneUrl: String(r['clone_url']),
      secretScanning: statusOf(security['secret_scanning']),
      secretScanningPushProtection: statusOf(security['secret_scanning_push_protection']),
    };
  }

  async getVulnerabilityAlerts(owner: string, name: string): Promise<boolean> {
    return (await this.getOrUndefined(`repos/${owner}/${name}/vulnerability-alerts`)) !== undefined;
  }

  async getAutomatedSecurityFixes(owner: string, name: string): Promise<boolean> {
    const value = await this.getOrUndefined(`repos/${owner}/${name}/automated-security-fixes`);
    return asRecord(value)['enabled'] === true;
  }

  async getPrivateVulnerabilityReporting(owner: string, name: string): Promise<boolean> {
    const value = await this.getOrUndefined(
      `repos/${owner}/${name}/private-vulnerability-reporting`,
    );
    return asRecord(value)['enabled'] === true;
  }

  async getCodeScanningDefaultSetup(owner: string, name: string): Promise<string> {
    const value = await this.getOrUndefined(`repos/${owner}/${name}/code-scanning/default-setup`);
    const state = asRecord(value)['state'];
    return typeof state === 'string' ? state : 'not-configured';
  }

  async listRulesets(owner: string, name: string): Promise<RulesetSummary[]> {
    const value = await this.requestJson('GET', `repos/${owner}/${name}/rulesets`);
    if (!Array.isArray(value)) return [];
    return value.map((entry) => {
      const r = asRecord(entry);
      return { id: Number(r['id']), name: String(r['name']) };
    });
  }

  async getRuleset(owner: string, name: string, id: number): Promise<Record<string, unknown>> {
    return asRecord(await this.requestJson('GET', `repos/${owner}/${name}/rulesets/${String(id)}`));
  }

  async hasCodeQlAnalysisOnMain(owner: string, name: string): Promise<boolean> {
    const value = await this.getOrUndefined(
      `repos/${owner}/${name}/code-scanning/analyses?ref=refs/heads/main&tool_name=CodeQL&per_page=1`,
    );
    return Array.isArray(value) && value.length > 0;
  }

  async listLabels(owner: string, name: string): Promise<string[]> {
    const value = await this.requestJson('GET', `repos/${owner}/${name}/labels?per_page=100`);
    return Array.isArray(value) ? value.map((entry) => String(asRecord(entry)['name'])) : [];
  }

  /** A label that is already there is not an error: a new repository has GitHub's own. */
  async createLabel(owner: string, name: string, label: string): Promise<void> {
    try {
      await this.request('POST', `repos/${owner}/${name}/labels`, { name: label });
    } catch (error) {
      if (error instanceof GitHubApiError && error.message.includes('already_exists')) return;
      throw error;
    }
  }

  async actionsAppId(): Promise<number> {
    const app = asRecord(await this.requestJson('GET', 'apps/github-actions'));
    const id = Number(app['id']);
    if (!Number.isInteger(id))
      throw new GitHubApiError('Could not resolve the GitHub Actions app ID', null);
    return id;
  }

  async createRepository(owner: string, name: string): Promise<void> {
    const result = await this.runner.run('gh', [
      'repo',
      'create',
      `${owner}/${name}`,
      '--public',
      '--source',
      '.',
      '--remote',
      'origin',
      '--push',
    ]);
    if (result.kind === 'not-found')
      throw new GitHubApiError('The GitHub CLI (gh) is not installed', null);
    if (result.exitCode !== 0) {
      throw new GitHubApiError(
        `Creating ${owner}/${name} failed: ${(result.stderr || result.stdout).trim()}`,
        null,
      );
    }
  }

  /** Creates an empty public repository (used when origin already names it but it is missing). */
  async createEmptyRepository(owner: string, name: string): Promise<void> {
    const result = await this.runner.run('gh', ['repo', 'create', `${owner}/${name}`, '--public']);
    if (result.kind === 'not-found')
      throw new GitHubApiError('The GitHub CLI (gh) is not installed', null);
    if (result.exitCode !== 0) {
      throw new GitHubApiError(
        `Creating ${owner}/${name} failed: ${(result.stderr || result.stdout).trim()}`,
        null,
      );
    }
  }

  async setDefaultBranch(owner: string, name: string, branch: string): Promise<void> {
    await this.request('PATCH', `repos/${owner}/${name}`, { default_branch: branch });
  }

  async enableVulnerabilityAlerts(owner: string, name: string): Promise<void> {
    await this.request('PUT', `repos/${owner}/${name}/vulnerability-alerts`);
  }

  async enableAutomatedSecurityFixes(owner: string, name: string): Promise<void> {
    await this.request('PUT', `repos/${owner}/${name}/automated-security-fixes`);
  }

  async enableSecretScanning(owner: string, name: string): Promise<void> {
    await this.request('PATCH', `repos/${owner}/${name}`, {
      security_and_analysis: {
        secret_scanning: { status: 'enabled' },
        secret_scanning_push_protection: { status: 'enabled' },
      },
    });
  }

  async enablePrivateVulnerabilityReporting(owner: string, name: string): Promise<void> {
    await this.request('PUT', `repos/${owner}/${name}/private-vulnerability-reporting`);
  }

  async disableCodeScanningDefaultSetup(owner: string, name: string): Promise<void> {
    await this.request('PATCH', `repos/${owner}/${name}/code-scanning/default-setup`, {
      state: 'not-configured',
    });
  }

  async createRuleset(owner: string, name: string, payload: RulesetPayload): Promise<void> {
    await this.request('POST', `repos/${owner}/${name}/rulesets`, payload);
  }

  async updateRuleset(
    owner: string,
    name: string,
    id: number,
    payload: RulesetPayload,
  ): Promise<void> {
    await this.request('PUT', `repos/${owner}/${name}/rulesets/${String(id)}`, payload);
  }
}
