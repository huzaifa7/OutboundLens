import { describe, expect, it } from 'vitest';
import { baseRuleset } from '../../scripts/lib/governance-spec.ts';
import { runVerify } from '../../scripts/verify-github.ts';
import { FakeRunner } from './fakes/fake-runner.ts';
import {
  gatedLiveRuleset,
  governedState,
  liveRuleset,
  scriptGitHub,
  type FakeRepoState,
} from './fakes/fake-github.ts';

async function verify(
  state: FakeRepoState,
  args: string[] = [],
): Promise<{ code: number; lines: string[]; runner: FakeRunner }> {
  const runner = scriptGitHub(new FakeRunner(), state);
  const lines: string[] = [];
  const code = await runVerify(runner, args, (line) => lines.push(line));
  return { code, lines, runner };
}

const line = (lines: string[], setting: string): string | undefined =>
  lines.find((l) =>
    new RegExp(`^(PASS|FAIL|PENDING) ${setting.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`).test(l),
  );

describe('verify:github (FR-012a)', () => {
  it('passes a fully governed repository and prints one PASS line per setting', async () => {
    const { code, lines } = await verify(
      governedState({ codeqlAnalysisOnMain: true, rulesets: [gatedLiveRuleset()] }),
    );
    expect(lines.filter((l) => !l.startsWith('PASS'))).toEqual([]);
    expect(code).toBe(0);
    for (const setting of [
      'visibility',
      'default_branch',
      'licence',
      'vulnerability_alerts',
      'automated_security_fixes',
      'secret_scanning',
      'secret_scanning_push_protection',
      'private_vulnerability_reporting',
      'code_scanning_default_setup',
      'ruleset main-protection',
      'ruleset.enforcement',
      'ruleset.target',
      'ruleset.conditions',
      'ruleset.bypass_actors',
      'rule deletion',
      'rule non_fast_forward',
      'rule pull_request.required_approving_review_count',
      'rule required_status_checks.contexts',
      'rule required_status_checks.strict',
      'rule required_status_checks.integration_id ci-required',
      'rule required_status_checks.integration_id codeql-required',
      'rule required_status_checks.integration_id dependency-review',
      'code_scanning gate',
    ]) {
      expect(line(lines, setting), setting).toMatch(/^PASS .*: expected .*, actual .*/);
    }
  });

  it('makes no mutating API calls', async () => {
    const { runner } = await verify(governedState());
    expect(runner.calls.length).toBeGreaterThan(5);
    expect(runner.mutatingCalls()).toEqual([]);
  });

  it('fails when bypass_actors is not empty', async () => {
    const ruleset = {
      ...liveRuleset(),
      bypass_actors: [{ actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' }],
    };
    const { code, lines } = await verify(governedState({ rulesets: [ruleset] }));
    expect(code).toBe(1);
    expect(line(lines, 'ruleset.bypass_actors')).toMatch(/^FAIL/);
  });

  it('fails when a required check is bound to another source than GitHub Actions', async () => {
    const payload = baseRuleset();
    const rule = payload.rules.find((r) => r.type === 'required_status_checks');
    (rule?.parameters?.['required_status_checks'] as { integration_id?: number }[])[1] = {
      context: 'codeql-required',
    } as {
      integration_id?: number;
    };
    const { code, lines } = await verify(governedState({ rulesets: [liveRuleset(payload)] }));
    expect(code).toBe(1);
    expect(line(lines, 'rule required_status_checks.integration_id codeql-required')).toMatch(
      /^FAIL .*expected 15368, actual any source/,
    );
  });

  it('compares the binding with the runtime-resolved Actions app ID', async () => {
    const { code, lines } = await verify(governedState({ actionsAppId: 777 }));
    expect(code).toBe(1);
    expect(line(lines, 'rule required_status_checks.integration_id ci-required')).toMatch(
      /expected 777, actual 15368/,
    );
  });

  it('fails on a missing or extra required check name', async () => {
    const payload = baseRuleset();
    const rule = payload.rules.find((r) => r.type === 'required_status_checks');
    if (rule?.parameters) {
      rule.parameters['required_status_checks'] = [
        { context: 'ci-required', integration_id: 15368 },
        { context: 'lint', integration_id: 15368 },
      ];
    }
    const { code, lines } = await verify(governedState({ rulesets: [liveRuleset(payload)] }));
    expect(code).toBe(1);
    expect(line(lines, 'rule required_status_checks.contexts')).toMatch(/^FAIL/);
  });

  it.each([
    ['visibility', { visibility: 'private' }],
    ['default_branch', { defaultBranch: 'master' }],
    ['licence', { licence: 'mit' }],
    ['vulnerability_alerts', { vulnerabilityAlerts: false }],
    ['automated_security_fixes', { automatedSecurityFixes: false }],
    ['secret_scanning', { secretScanning: false }],
    ['secret_scanning_push_protection', { pushProtection: false }],
    ['private_vulnerability_reporting', { privateVulnerabilityReporting: false }],
    ['code_scanning_default_setup', { codeScanningDefaultSetup: 'configured' }],
    ['ruleset main-protection', { rulesets: [] }],
  ] as [string, Partial<FakeRepoState>][])(
    'fails and names %s when it differs',
    async (setting, override) => {
      const { code, lines } = await verify(governedState(override));
      expect(code).toBe(1);
      expect(line(lines, setting)).toMatch(/^FAIL .*: expected .*, actual .*/);
    },
  );

  it('fails when the ruleset is not active', async () => {
    const { code, lines } = await verify(
      governedState({ rulesets: [{ ...liveRuleset(), enforcement: 'evaluate' }] }),
    );
    expect(code).toBe(1);
    expect(line(lines, 'ruleset.enforcement')).toMatch(/^FAIL .*expected active, actual evaluate/);
  });

  it('fails when the pull_request rule requires approvals', async () => {
    const payload = baseRuleset();
    const rule = payload.rules.find((r) => r.type === 'pull_request');
    if (rule?.parameters) rule.parameters['required_approving_review_count'] = 1;
    const { code, lines } = await verify(governedState({ rulesets: [liveRuleset(payload)] }));
    expect(code).toBe(1);
    expect(line(lines, 'rule pull_request.required_approving_review_count')).toMatch(
      /expected 0, actual 1/,
    );
  });

  it('fails and stops when the repository does not exist', async () => {
    const { code, lines } = await verify(governedState({ exists: false }));
    expect(code).toBe(1);
    expect(line(lines, 'repository')).toMatch(
      /^FAIL repository: expected octo\/OutboundLens to exist, actual not found/,
    );
  });

  describe('code-scanning gate (U4, research R8)', () => {
    it('is PENDING and still exits 0 when main has no CodeQL analysis and the rule is absent', async () => {
      const { code, lines } = await verify(governedState({ codeqlAnalysisOnMain: false }));
      expect(line(lines, 'code_scanning gate')).toMatch(/^PENDING code_scanning gate/);
      expect(code).toBe(0);
    });

    it('FAILs and exits 1 when main has an analysis but the rule is absent', async () => {
      const { code, lines } = await verify(governedState({ codeqlAnalysisOnMain: true }));
      expect(line(lines, 'code_scanning gate')).toMatch(/^FAIL code_scanning gate/);
      expect(code).toBe(1);
    });

    it('PASSes when the rule is present', async () => {
      const { code, lines } = await verify(
        governedState({ codeqlAnalysisOnMain: true, rulesets: [gatedLiveRuleset()] }),
      );
      expect(line(lines, 'code_scanning gate')).toMatch(/^PASS code_scanning gate/);
      expect(code).toBe(0);
    });

    it('FAILs when the rule has weaker thresholds', async () => {
      const ruleset = gatedLiveRuleset();
      const rules = ruleset['rules'] as { type: string; parameters?: Record<string, unknown> }[];
      const scanning = rules.find((r) => r.type === 'code_scanning');
      if (scanning) {
        scanning.parameters = {
          code_scanning_tools: [
            { tool: 'CodeQL', security_alerts_threshold: 'critical', alerts_threshold: 'errors' },
          ],
        };
      }
      const { code, lines } = await verify(
        governedState({ codeqlAnalysisOnMain: true, rulesets: [ruleset] }),
      );
      expect(line(lines, 'code_scanning gate')).toMatch(/^FAIL/);
      expect(code).toBe(1);
    });
  });

  it('uses --owner and --name when given', async () => {
    const runner = scriptGitHub(new FakeRunner(), governedState());
    await runVerify(runner, ['--owner', 'octo', '--name', 'OutboundLens'], () => undefined);
    expect(runner.calls.some((c) => c.args.join(' ') === 'api --method GET user')).toBe(false);
  });

  it('rejects an unknown argument', async () => {
    const lines: string[] = [];
    const code = await runVerify(new FakeRunner(), ['--bogus'], (l) => lines.push(l));
    expect(code).toBe(1);
    expect(lines.join('\n')).toMatch(/--bogus/);
  });
});
