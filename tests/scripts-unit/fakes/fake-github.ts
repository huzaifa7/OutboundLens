import { baseRuleset, gatedRuleset } from '../../../scripts/lib/governance-spec.ts';
import { FakeRunner, httpError, ok, okJson } from './fake-runner.ts';

/** The live state of a fake GitHub repository, as the GitHub API would report it. */
export interface FakeRepoState {
  exists: boolean;
  visibility: string;
  defaultBranch: string;
  licence: string | null;
  secretScanning: boolean;
  pushProtection: boolean;
  vulnerabilityAlerts: boolean;
  automatedSecurityFixes: boolean;
  privateVulnerabilityReporting: boolean;
  codeScanningDefaultSetup: string;
  /** Rulesets as returned by GET /rulesets/{id}. */
  rulesets: Record<string, unknown>[];
  codeqlAnalysisOnMain: boolean;
  actionsAppId: number;
  /** The names of the repository's issue labels. */
  labels: string[];
}

export const OWNER = 'octo';
export const NAME = 'OutboundLens';
const repoPath = `repos/${OWNER}/${NAME}`;
export const CLONE_URL = `https://github.com/${OWNER}/${NAME}.git`;

/** A ruleset as the API returns it: the payload plus server-added fields and defaults. */
export function liveRuleset(payload = baseRuleset(), id = 42): Record<string, unknown> {
  return {
    id,
    source_type: 'Repository',
    source: `${OWNER}/${NAME}`,
    ...payload,
    rules: payload.rules.map((rule) =>
      rule.type === 'pull_request'
        ? {
            ...rule,
            parameters: {
              ...rule.parameters,
              allowed_merge_methods: ['merge', 'squash', 'rebase'],
            },
          }
        : rule.type === 'required_status_checks'
          ? { ...rule, parameters: { ...rule.parameters, do_not_enforce_on_create: false } }
          : rule,
    ),
  };
}

export function governedState(overrides: Partial<FakeRepoState> = {}): FakeRepoState {
  return {
    exists: true,
    visibility: 'public',
    defaultBranch: 'main',
    licence: 'apache-2.0',
    secretScanning: true,
    pushProtection: true,
    vulnerabilityAlerts: true,
    automatedSecurityFixes: true,
    privateVulnerabilityReporting: true,
    codeScanningDefaultSetup: 'not-configured',
    rulesets: [liveRuleset()],
    codeqlAnalysisOnMain: false,
    actionsAppId: 15368,
    labels: ['bug', 'defect', 'limitation', 'request', 'question'],
    ...overrides,
  };
}

export function gatedLiveRuleset(): Record<string, unknown> {
  return liveRuleset(gatedRuleset());
}

const get = (path: string): string[] => ['api', '--method', 'GET', path];

/** Scripts every read-only GitHub API call the governance scripts make. */
export function scriptGitHub(runner: FakeRunner, state: FakeRepoState, login = OWNER): FakeRunner {
  runner
    .on('gh', ['--version'], ok('gh version 2.106.1'))
    .on(
      'gh',
      ['auth', 'status'],
      ok(
        `✓ Logged in to github.com account ${login} (keyring)\n  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'`,
      ),
    )
    .on('gh', get('user'), okJson({ login, id: 1 }))
    .on(
      'gh',
      get('apps/github-actions'),
      okJson({ id: state.actionsAppId, slug: 'github-actions' }),
    );
  if (!state.exists) {
    runner.on('gh', get(repoPath), httpError(404, 'Not Found'));
    return runner;
  }
  runner
    .on(
      'gh',
      get(repoPath),
      okJson({
        visibility: state.visibility,
        default_branch: state.defaultBranch,
        license: state.licence === null ? null : { key: state.licence },
        clone_url: CLONE_URL,
        security_and_analysis: {
          secret_scanning: { status: state.secretScanning ? 'enabled' : 'disabled' },
          secret_scanning_push_protection: {
            status: state.pushProtection ? 'enabled' : 'disabled',
          },
        },
      }),
    )
    .on(
      'gh',
      get(`${repoPath}/vulnerability-alerts`),
      state.vulnerabilityAlerts ? ok() : httpError(404, 'Not Found'),
    )
    .on(
      'gh',
      get(`${repoPath}/automated-security-fixes`),
      okJson({ enabled: state.automatedSecurityFixes, paused: false }),
    )
    .on(
      'gh',
      get(`${repoPath}/private-vulnerability-reporting`),
      okJson({ enabled: state.privateVulnerabilityReporting }),
    )
    .on(
      'gh',
      get(`${repoPath}/code-scanning/default-setup`),
      okJson({ state: state.codeScanningDefaultSetup }),
    )
    .on(
      'gh',
      get(`${repoPath}/rulesets`),
      okJson(state.rulesets.map((r) => ({ id: r['id'], name: r['name'] }))),
    )
    .on(
      'gh',
      get(`${repoPath}/code-scanning/analyses?ref=refs/heads/main&tool_name=CodeQL&per_page=1`),
      state.codeqlAnalysisOnMain ? okJson([{ id: 9 }]) : httpError(404, 'no analysis found'),
    );
  runner.on(
    'gh',
    get(`${repoPath}/labels?per_page=100`),
    okJson(state.labels.map((name) => ({ name }))),
  );
  for (const ruleset of state.rulesets) {
    runner.on('gh', get(`${repoPath}/rulesets/${String(ruleset['id'])}`), okJson(ruleset));
  }
  return runner;
}
