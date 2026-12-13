import { describe, expect, it } from 'vitest';
import { runProvision } from '../../scripts/provision-github.ts';
import { fail, FakeRunner, httpError, notFound, ok, okJson } from './fakes/fake-runner.ts';
import {
  CLONE_URL,
  gatedLiveRuleset,
  governedState,
  scriptGitHub,
  type FakeRepoState,
} from './fakes/fake-github.ts';

const LOCAL = 'a'.repeat(40);
const REMOTE_AHEAD = 'c'.repeat(40);

interface LocalGit {
  branch: string;
  localMain: string | null;
  origin: string | null;
  remoteMain: string | null;
  remoteKnownLocally: boolean;
  remoteIsAncestorOfLocal: boolean;
  localIsAncestorOfRemote: boolean;
  fetchFails: boolean;
}

function localGit(overrides: Partial<LocalGit> = {}): LocalGit {
  return {
    branch: 'main',
    localMain: LOCAL,
    origin: CLONE_URL,
    remoteMain: LOCAL,
    remoteKnownLocally: true,
    remoteIsAncestorOfLocal: true,
    localIsAncestorOfRemote: true,
    fetchFails: false,
    ...overrides,
  };
}

function scriptGit(runner: FakeRunner, git: LocalGit): FakeRunner {
  const remote = git.remoteMain ?? '';
  let fetched = false;
  runner
    .on('git', ['--version'], ok('git version 2.47.1'))
    .on('git', ['rev-parse', '--abbrev-ref', 'HEAD'], ok(`${git.branch}\n`))
    .on(
      'git',
      ['rev-parse', '--verify', '--quiet', 'refs/heads/main^{commit}'],
      git.localMain === null ? fail(1) : ok(git.localMain),
    )
    .on(
      'git',
      ['remote', 'get-url', 'origin'],
      git.origin === null ? fail(2, 'error: No such remote') : ok(git.origin),
    )
    .on(
      'git',
      ['ls-remote'],
      ok(git.remoteMain === null ? '' : `${git.remoteMain}\trefs/heads/main\n`),
    )
    .on('git', ['cat-file', '-e'], () => (git.remoteKnownLocally || fetched ? ok() : fail(1)))
    .on(
      'git',
      ['merge-base', '--is-ancestor', remote, LOCAL],
      git.remoteIsAncestorOfLocal ? ok() : fail(1),
    )
    .on(
      'git',
      ['merge-base', '--is-ancestor', LOCAL, remote],
      git.localIsAncestorOfRemote ? ok() : fail(1),
    )
    .on('git', ['fetch'], () => {
      if (git.fetchFails) return fail(128, 'fatal: Authentication failed');
      fetched = true;
      return ok();
    })
    .on('git', ['remote', 'add'], ok())
    .on('git', ['push'], ok());
  return runner;
}

function scriptWrites(runner: FakeRunner): FakeRunner {
  for (const method of ['PATCH', 'PUT', 'POST'])
    runner.on('gh', ['api', '--method', method], okJson({}));
  return runner.on('gh', ['repo', 'create'], ok());
}

async function provision(
  state: FakeRepoState,
  git: LocalGit,
  args: string[] = [],
  configure?: (runner: FakeRunner) => void,
): Promise<{ code: number; lines: string[]; runner: FakeRunner }> {
  const runner = scriptWrites(scriptGit(scriptGitHub(new FakeRunner(), state), git));
  configure?.(runner);
  const lines: string[] = [];
  const code = await runProvision(runner, args, (l) => lines.push(l));
  return { code, lines, runner };
}

const out = (lines: string[]): string => lines.join('\n');

describe('provision:github CLI (FR-001 to FR-004)', () => {
  it('exit 0: provisions a new repository and prints a step summary', async () => {
    const { code, lines, runner } = await provision(
      governedState({ exists: false }),
      localGit({ origin: null, remoteMain: null }),
    );
    expect(code).toBe(0);
    expect(runner.calls.some((c) => c.command === 'gh' && c.args[1] === 'create')).toBe(true);
    expect(out(lines)).toMatch(/^created\s+repository/m);
    expect(out(lines)).toMatch(/^created\s+ruleset/m);
    expect(out(lines)).toMatch(/^updated\s+secret-scanning/m);
  });

  it('exit 0: a governed repository reports every step unchanged or skipped and makes no change (SC-002)', async () => {
    const { code, lines, runner } = await provision(governedState(), localGit());
    expect(code).toBe(0);
    expect(runner.mutatingCalls()).toEqual([]);
    expect(lines.filter((l) => /^(created|updated)\s/.test(l))).toEqual([]);
    expect(out(lines)).toMatch(/^unchanged\s+ruleset/m);
    expect(out(lines)).toMatch(/^skipped\s+push/m);
  });

  describe('exit 2: missing prerequisites (FR-002)', () => {
    it.each([
      [
        'gh is missing',
        (r: FakeRunner) => r.on('gh', ['--version'], notFound('gh')),
        /GitHub CLI \(gh\) is not installed/,
      ],
      [
        'gh is not authenticated',
        (r: FakeRunner) =>
          r.on('gh', ['auth', 'status'], fail(1, 'You are not logged into any GitHub hosts.')),
        /not authenticated.*gh auth login/,
      ],
      [
        'the workflow scope is missing',
        (r: FakeRunner) =>
          r.on(
            'gh',
            ['auth', 'status'],
            ok("✓ Logged in to github.com account octo\n  - Token scopes: 'repo'"),
          ),
        /missing token scope.*workflow.*gh auth refresh -s repo,workflow/,
      ],
      [
        'the token scopes are unknown',
        (r: FakeRunner) =>
          r.on('gh', ['auth', 'status'], ok('✓ Logged in to github.com account octo (GH_TOKEN)')),
        /Could not determine.*token scopes/,
      ],
      [
        'git is missing',
        (r: FakeRunner) => r.on('git', ['--version'], notFound('git')),
        /Git is not installed/,
      ],
      [
        'local main has no commits',
        (r: FakeRunner) =>
          r.on('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/main^{commit}'], fail(1)),
        /local branch main.*no commits/,
      ],
    ])('%s', async (_name, configure, message) => {
      const { code, lines, runner } = await provision(
        governedState({ exists: false }),
        localGit({ origin: null }),
        [],
        configure,
      );
      expect(code).toBe(2);
      expect(out(lines)).toMatch(message);
      expect(runner.mutatingCalls()).toEqual([]);
    });

    it('an organisation owner without create permission', async () => {
      const { code, lines, runner } = await provision(
        governedState({ exists: false }),
        localGit({ origin: null }),
        ['--owner', 'acme'],
        (r) =>
          r
            .on(
              'gh',
              ['api', '--method', 'GET', 'orgs/acme'],
              okJson({ login: 'acme', members_can_create_public_repositories: false }),
            )
            .on(
              'gh',
              ['api', '--method', 'GET', 'user/memberships/orgs/acme'],
              okJson({ state: 'active', role: 'member' }),
            ),
      );
      expect(code).toBe(2);
      expect(out(lines)).toMatch(/cannot create repositories in acme/);
      expect(runner.mutatingCalls()).toEqual([]);
    });

    it('an owner that does not exist', async () => {
      const { code, lines } = await provision(
        governedState({ exists: false }),
        localGit({ origin: null }),
        ['--owner', 'ghost'],
        (r) => r.on('gh', ['api', '--method', 'GET', 'orgs/ghost'], httpError(404, 'Not Found')),
      );
      expect(code).toBe(2);
      expect(out(lines)).toMatch(/ghost.*not.*organisation/);
    });

    it('enabling the gate before main has a CodeQL analysis', async () => {
      const { code, lines, runner } = await provision(governedState(), localGit(), [
        '--enable-code-scanning-gate',
      ]);
      expect(code).toBe(2);
      expect(out(lines)).toMatch(/CodeQL analysis/);
      expect(runner.mutatingCalls()).toEqual([]);
    });
  });

  describe('exit 3: unsafe targets (FR-003)', () => {
    it('origin points at another repository', async () => {
      const { code, lines, runner } = await provision(
        governedState(),
        localGit({ origin: 'https://github.com/other/thing.git' }),
      );
      expect(code).toBe(3);
      expect(out(lines)).toMatch(/origin points to https:\/\/github\.com\/other\/thing\.git/);
      expect(runner.mutatingCalls()).toEqual([]);
    });

    it('an unrelated repository with the intended name', async () => {
      const { code, lines, runner } = await provision(
        governedState(),
        localGit({
          origin: null,
          remoteMain: REMOTE_AHEAD,
          remoteKnownLocally: false,
          remoteIsAncestorOfLocal: false,
        }),
      );
      expect(code).toBe(3);
      expect(out(lines)).toMatch(/unrelated/);
      expect(runner.mutatingCalls()).toEqual([]);
      expect(runner.calls.some((c) => c.args[0] === 'fetch')).toBe(false);
    });

    it('diverged histories after a fetch', async () => {
      const { code, lines } = await provision(
        governedState(),
        localGit({
          remoteMain: REMOTE_AHEAD,
          remoteKnownLocally: false,
          remoteIsAncestorOfLocal: false,
          localIsAncestorOfRemote: false,
        }),
      );
      expect(code).toBe(3);
      expect(out(lines)).toMatch(/diverged/);
    });
  });

  it('a remote ahead of local main: fetches, then reconciles without pushing (l)', async () => {
    const { code, lines, runner } = await provision(
      governedState({ privateVulnerabilityReporting: false }),
      localGit({
        remoteMain: REMOTE_AHEAD,
        remoteKnownLocally: false,
        remoteIsAncestorOfLocal: false,
      }),
    );
    expect(code).toBe(0);
    expect(runner.calls.some((c) => c.args[0] === 'fetch')).toBe(true);
    expect(runner.calls.some((c) => c.args[0] === 'push')).toBe(false);
    expect(out(lines)).toMatch(/^updated\s+private-vulnerability-reporting/m);
  });

  it('exit 1: a failed fetch names the failure and changes nothing (n)', async () => {
    const { code, lines, runner } = await provision(
      governedState(),
      localGit({
        remoteMain: REMOTE_AHEAD,
        remoteKnownLocally: false,
        remoteIsAncestorOfLocal: false,
        fetchFails: true,
      }),
    );
    expect(code).toBe(1);
    expect(out(lines)).toMatch(/Authentication failed/);
    expect(runner.mutatingCalls()).toEqual([]);
  });

  it('exit 1: a platform rejection names the control it could not apply (Edge Cases)', async () => {
    const { code, lines } = await provision(
      governedState({ privateVulnerabilityReporting: false }),
      localGit(),
      [],
      (r) =>
        r.on(
          'gh',
          ['api', '--method', 'PUT', 'repos/octo/OutboundLens/private-vulnerability-reporting'],
          httpError(422, 'Feature not available'),
        ),
    );
    expect(code).toBe(1);
    expect(out(lines)).toMatch(/^FAIL\s+private-vulnerability-reporting: .*Feature not available/m);
  });

  it('creates a missing feedback label, and tolerates one GitHub made by default', async () => {
    const { code, lines, runner } = await provision(
      governedState({ labels: ['defect', 'request', 'question'] }),
      localGit(),
    );
    expect(code).toBe(0);
    expect(out(lines)).toMatch(/^created\s+label: limitation/m);
    const posts = runner.mutatingCalls();
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]?.input ?? '{}')).toMatchObject({ name: 'limitation' });

    const taken = await provision(governedState({ labels: [] }), localGit(), [], (r) =>
      r.on(
        'gh',
        ['api', '--method', 'POST', 'repos/octo/OutboundLens/labels'],
        httpError(422, 'Validation Failed: already_exists'),
      ),
    );
    expect(taken.code).toBe(0);
  });

  it('--dry-run prints the plan and makes zero mutating calls (g)', async () => {
    const { code, lines, runner } = await provision(
      governedState({ exists: false }),
      localGit({ origin: null, remoteMain: null }),
      ['--dry-run'],
    );
    expect(code).toBe(0);
    expect(runner.mutatingCalls()).toEqual([]);
    expect(out(lines)).toMatch(/^would create\s+repository/m);
  });

  it('--enable-code-scanning-gate with an analysis updates the ruleset, and a re-run reports it unchanged (k)', async () => {
    const first = await provision(governedState({ codeqlAnalysisOnMain: true }), localGit(), [
      '--enable-code-scanning-gate',
    ]);
    expect(first.code).toBe(0);
    expect(out(first.lines)).toMatch(/^updated\s+ruleset/m);
    const put = first.runner.calls.find(
      (c) => c.args.includes('PUT') && c.args.includes('repos/octo/OutboundLens/rulesets/42'),
    );
    expect(JSON.parse(put?.input ?? '{}')).toMatchObject({
      rules: expect.arrayContaining([
        expect.objectContaining({ type: 'code_scanning' }),
      ]) as unknown,
    });

    const second = await provision(
      governedState({ codeqlAnalysisOnMain: true, rulesets: [gatedLiveRuleset()] }),
      localGit(),
      ['--enable-code-scanning-gate'],
    );
    expect(second.code).toBe(0);
    expect(out(second.lines)).toMatch(/^unchanged\s+ruleset/m);
  });

  it('exit 1: an invalid repository name is rejected before any API call (h)', async () => {
    const { code, lines, runner } = await provision(governedState(), localGit(), [
      '--name',
      'bad name',
    ]);
    expect(code).toBe(1);
    expect(out(lines)).toMatch(/Invalid repository name/);
    expect(runner.calls.filter((c) => c.command === 'gh' && c.args[0] === 'api')).toEqual([]);
  });

  it('exit 1: an unknown argument', async () => {
    const { code } = await provision(governedState(), localGit(), ['--force']);
    expect(code).toBe(1);
  });
});
