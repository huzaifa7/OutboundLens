import { describe, expect, it } from 'vitest';
import { GitHubApiError, GitHubClient } from '../../scripts/lib/github-client.ts';
import { baseRuleset } from '../../scripts/lib/governance-spec.ts';
import { fail, FakeRunner, httpError, notFound, ok, okJson } from './fakes/fake-runner.ts';

const api = (method: string, path: string): string[] => ['api', '--method', method, path];

describe('GitHub client', () => {
  describe('installation and authentication (FR-002)', () => {
    it('detects whether gh is installed', async () => {
      expect(
        await new GitHubClient(
          new FakeRunner().on('gh', ['--version'], ok('gh version 2.106.1')),
        ).isInstalled(),
      ).toBe(true);
      expect(
        await new GitHubClient(
          new FakeRunner().on('gh', ['--version'], notFound('gh')),
        ).isInstalled(),
      ).toBe(false);
    });

    it('parses an authenticated session and its token scopes', async () => {
      const status = [
        'github.com',
        '  ✓ Logged in to github.com account octo (keyring)',
        '  - Active account: true',
        "  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'",
      ].join('\n');
      const runner = new FakeRunner().on('gh', ['auth', 'status'], ok(status));
      expect(await new GitHubClient(runner).authStatus()).toEqual({
        authenticated: true,
        scopes: ['gist', 'read:org', 'repo', 'workflow'],
      });
      expect(runner.calls[0]?.args).toEqual(['auth', 'status', '--hostname', 'github.com']);
    });

    it('reads the status from stderr too (older gh versions)', async () => {
      const runner = new FakeRunner().on(
        'gh',
        ['auth', 'status'],
        ok('', '✓ Logged in to github.com as octo\n✓ Token scopes: repo, workflow'),
      );
      expect(await new GitHubClient(runner).authStatus()).toEqual({
        authenticated: true,
        scopes: ['repo', 'workflow'],
      });
    });

    it('reports an unauthenticated session', async () => {
      const runner = new FakeRunner().on(
        'gh',
        ['auth', 'status'],
        fail(1, 'You are not logged into any GitHub hosts. To log in, run: gh auth login'),
      );
      expect(await new GitHubClient(runner).authStatus()).toEqual({
        authenticated: false,
        scopes: null,
      });
    });

    it('reports unknown scopes as null when gh does not list them', async () => {
      const runner = new FakeRunner().on(
        'gh',
        ['auth', 'status'],
        ok('✓ Logged in to github.com account octo (GH_TOKEN)'),
      );
      expect(await new GitHubClient(runner).authStatus()).toEqual({
        authenticated: true,
        scopes: null,
      });
    });
  });

  describe('owner (RemoteRepository.owner)', () => {
    it('reads the authenticated user', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'user'),
        okJson({ login: 'octo', id: 7 }),
      );
      expect(await new GitHubClient(runner).currentUser()).toEqual({ login: 'octo', id: 7 });
    });

    it('treats the authenticated account as a valid owner', async () => {
      const client = new GitHubClient(new FakeRunner());
      expect(await client.ownerPermission('octo', 'octo')).toEqual({ kind: 'user' });
    });

    it('accepts an organisation where the user is an admin', async () => {
      const runner = new FakeRunner()
        .on(
          'gh',
          api('GET', 'orgs/acme'),
          okJson({ login: 'acme', members_can_create_public_repositories: false }),
        )
        .on(
          'gh',
          api('GET', 'user/memberships/orgs/acme'),
          okJson({ state: 'active', role: 'admin' }),
        );
      expect(await new GitHubClient(runner).ownerPermission('acme', 'octo')).toEqual({
        kind: 'org',
        canCreate: true,
      });
    });

    it('accepts an organisation that lets members create public repositories', async () => {
      const runner = new FakeRunner()
        .on(
          'gh',
          api('GET', 'orgs/acme'),
          okJson({ login: 'acme', members_can_create_public_repositories: true }),
        )
        .on(
          'gh',
          api('GET', 'user/memberships/orgs/acme'),
          okJson({ state: 'active', role: 'member' }),
        );
      expect(await new GitHubClient(runner).ownerPermission('acme', 'octo')).toEqual({
        kind: 'org',
        canCreate: true,
      });
    });

    it('refuses an organisation without create permission', async () => {
      const runner = new FakeRunner()
        .on(
          'gh',
          api('GET', 'orgs/acme'),
          okJson({ login: 'acme', members_can_create_public_repositories: false }),
        )
        .on(
          'gh',
          api('GET', 'user/memberships/orgs/acme'),
          okJson({ state: 'active', role: 'member' }),
        );
      expect(await new GitHubClient(runner).ownerPermission('acme', 'octo')).toEqual({
        kind: 'org',
        canCreate: false,
      });
    });

    it('refuses an organisation the user does not belong to', async () => {
      const runner = new FakeRunner()
        .on('gh', api('GET', 'orgs/acme'), okJson({ login: 'acme' }))
        .on('gh', api('GET', 'user/memberships/orgs/acme'), httpError(404, 'Not Found'));
      expect(await new GitHubClient(runner).ownerPermission('acme', 'octo')).toEqual({
        kind: 'org',
        canCreate: false,
      });
    });

    it('reports an owner that does not exist as an organisation', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'orgs/ghost'),
        httpError(404, 'Not Found'),
      );
      expect(await new GitHubClient(runner).ownerPermission('ghost', 'octo')).toEqual({
        kind: 'not-found',
      });
    });
  });

  describe('repository', () => {
    it('returns null when the repository does not exist', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'repos/octo/OutboundLens'),
        httpError(404, 'Not Found'),
      );
      expect(await new GitHubClient(runner).getRepository('octo', 'OutboundLens')).toBeNull();
    });

    it('reads repository settings', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'repos/octo/OutboundLens'),
        okJson({
          visibility: 'public',
          default_branch: 'main',
          license: { key: 'apache-2.0' },
          clone_url: 'https://github.com/octo/OutboundLens.git',
          security_and_analysis: {
            secret_scanning: { status: 'enabled' },
            secret_scanning_push_protection: { status: 'disabled' },
          },
        }),
      );
      expect(await new GitHubClient(runner).getRepository('octo', 'OutboundLens')).toEqual({
        visibility: 'public',
        defaultBranch: 'main',
        licence: 'apache-2.0',
        cloneUrl: 'https://github.com/octo/OutboundLens.git',
        secretScanning: true,
        secretScanningPushProtection: false,
      });
    });

    it('reads security settings', async () => {
      const runner = new FakeRunner()
        .on('gh', api('GET', 'repos/o/r/vulnerability-alerts'), ok())
        .on(
          'gh',
          api('GET', 'repos/o/r/automated-security-fixes'),
          okJson({ enabled: true, paused: false }),
        )
        .on(
          'gh',
          api('GET', 'repos/o/r/private-vulnerability-reporting'),
          okJson({ enabled: false }),
        )
        .on(
          'gh',
          api('GET', 'repos/o/r/code-scanning/default-setup'),
          okJson({ state: 'not-configured' }),
        );
      const client = new GitHubClient(runner);
      expect(await client.getVulnerabilityAlerts('o', 'r')).toBe(true);
      expect(await client.getAutomatedSecurityFixes('o', 'r')).toBe(true);
      expect(await client.getPrivateVulnerabilityReporting('o', 'r')).toBe(false);
      expect(await client.getCodeScanningDefaultSetup('o', 'r')).toBe('not-configured');
    });

    it('reads disabled vulnerability alerts from a 404', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'repos/o/r/vulnerability-alerts'),
        httpError(404, 'Not Found'),
      );
      expect(await new GitHubClient(runner).getVulnerabilityAlerts('o', 'r')).toBe(false);
    });

    it('writes repository and security settings with explicit methods', async () => {
      const runner = new FakeRunner().on('gh', ['api'], ok('{}'));
      const client = new GitHubClient(runner);
      await client.setDefaultBranch('o', 'r', 'main');
      await client.enableVulnerabilityAlerts('o', 'r');
      await client.enableAutomatedSecurityFixes('o', 'r');
      await client.enableSecretScanning('o', 'r');
      await client.enablePrivateVulnerabilityReporting('o', 'r');
      await client.disableCodeScanningDefaultSetup('o', 'r');
      expect(runner.calls.map((c) => c.args.slice(0, 4))).toEqual([
        api('PATCH', 'repos/o/r'),
        api('PUT', 'repos/o/r/vulnerability-alerts'),
        api('PUT', 'repos/o/r/automated-security-fixes'),
        api('PATCH', 'repos/o/r'),
        api('PUT', 'repos/o/r/private-vulnerability-reporting'),
        api('PATCH', 'repos/o/r/code-scanning/default-setup'),
      ]);
      expect(JSON.parse(runner.calls[0]?.input ?? '')).toEqual({ default_branch: 'main' });
      expect(JSON.parse(runner.calls[3]?.input ?? '')).toEqual({
        security_and_analysis: {
          secret_scanning: { status: 'enabled' },
          secret_scanning_push_protection: { status: 'enabled' },
        },
      });
      expect(JSON.parse(runner.calls[5]?.input ?? '')).toEqual({ state: 'not-configured' });
    });

    it('creates the repository as public from the local source and pushes', async () => {
      const runner = new FakeRunner().on('gh', ['repo', 'create'], ok());
      await new GitHubClient(runner).createRepository('octo', 'OutboundLens');
      expect(runner.calls[0]?.args).toEqual([
        'repo',
        'create',
        'octo/OutboundLens',
        '--public',
        '--source',
        '.',
        '--remote',
        'origin',
        '--push',
      ]);
    });
  });

  describe('rulesets', () => {
    it('lists rulesets and reads one by id', async () => {
      const runner = new FakeRunner()
        .on('gh', api('GET', 'repos/o/r/rulesets'), okJson([{ id: 42, name: 'main-protection' }]))
        .on(
          'gh',
          api('GET', 'repos/o/r/rulesets/42'),
          okJson({ id: 42, name: 'main-protection', rules: [] }),
        );
      const client = new GitHubClient(runner);
      expect(await client.listRulesets('o', 'r')).toEqual([{ id: 42, name: 'main-protection' }]);
      expect(await client.getRuleset('o', 'r', 42)).toEqual({
        id: 42,
        name: 'main-protection',
        rules: [],
      });
    });

    it('creates and updates a ruleset with the payload on stdin', async () => {
      const runner = new FakeRunner().on('gh', ['api'], okJson({ id: 42 }));
      const client = new GitHubClient(runner);
      const payload = baseRuleset();
      await client.createRuleset('o', 'r', payload);
      await client.updateRuleset('o', 'r', 42, payload);
      expect(runner.calls.map((c) => c.args.slice(0, 4))).toEqual([
        api('POST', 'repos/o/r/rulesets'),
        api('PUT', 'repos/o/r/rulesets/42'),
      ]);
      expect(runner.calls[0]?.args.slice(4)).toEqual(['--input', '-']);
      expect(JSON.parse(runner.calls[1]?.input ?? '')).toEqual(payload);
    });
  });

  describe('code scanning and the Actions app', () => {
    it('detects a completed CodeQL analysis on main', async () => {
      const path =
        'repos/o/r/code-scanning/analyses?ref=refs/heads/main&tool_name=CodeQL&per_page=1';
      const some = new FakeRunner().on('gh', api('GET', path), okJson([{ id: 1 }]));
      expect(await new GitHubClient(some).hasCodeQlAnalysisOnMain('o', 'r')).toBe(true);
      const none = new FakeRunner().on('gh', api('GET', path), httpError(404, 'no analysis found'));
      expect(await new GitHubClient(none).hasCodeQlAnalysisOnMain('o', 'r')).toBe(false);
      const empty = new FakeRunner().on('gh', api('GET', path), okJson([]));
      expect(await new GitHubClient(empty).hasCodeQlAnalysisOnMain('o', 'r')).toBe(false);
    });

    it('resolves the GitHub Actions app ID', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'apps/github-actions'),
        okJson({ id: 15368, slug: 'github-actions' }),
      );
      expect(await new GitHubClient(runner).actionsAppId()).toBe(15368);
    });
  });

  describe('errors', () => {
    it('maps API failures to a typed GitHubApiError with the HTTP status', async () => {
      const runner = new FakeRunner().on(
        'gh',
        api('GET', 'repos/o/r/rulesets'),
        httpError(403, 'Resource not accessible'),
      );
      const error = await new GitHubClient(runner).listRulesets('o', 'r').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitHubApiError);
      expect(error).toMatchObject({ status: 403 });
      expect((error as Error).message).toMatch(/Resource not accessible/);
    });

    it('maps a missing gh to a GitHubApiError without a status', async () => {
      const runner = new FakeRunner().on('gh', ['api'], notFound('gh'));
      const error = await new GitHubClient(runner).currentUser().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitHubApiError);
      expect(error).toMatchObject({ status: null });
    });

    it('rejects a response that is not JSON', async () => {
      const runner = new FakeRunner().on('gh', api('GET', 'user'), ok('not json'));
      await expect(new GitHubClient(runner).currentUser()).rejects.toBeInstanceOf(GitHubApiError);
    });
  });
});
