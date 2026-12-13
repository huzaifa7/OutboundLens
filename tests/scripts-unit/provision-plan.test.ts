import { describe, expect, it } from 'vitest';
import { baseRuleset, gatedRuleset } from '../../scripts/lib/governance-spec.ts';
import type { ObservedGovernance } from '../../scripts/lib/governance-state.ts';
import {
  classifyRemote,
  isIntendedOrigin,
  planProvisioning,
  validateRepositoryName,
  type PlanInput,
  type PlannedStep,
  type RemoteFacts,
} from '../../scripts/lib/provision-plan.ts';
import { CLONE_URL, liveRuleset } from './fakes/fake-github.ts';

function governance(overrides: Partial<ObservedGovernance> = {}): ObservedGovernance {
  return {
    repository: {
      visibility: 'public',
      defaultBranch: 'main',
      licence: 'apache-2.0',
      cloneUrl: CLONE_URL,
      secretScanning: true,
      secretScanningPushProtection: true,
    },
    vulnerabilityAlerts: true,
    automatedSecurityFixes: true,
    privateVulnerabilityReporting: true,
    codeScanningDefaultSetup: 'not-configured',
    rulesets: [liveRuleset()],
    codeqlAnalysisOnMain: false,
    ...overrides,
  };
}

function input(overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    owner: 'octo',
    name: 'OutboundLens',
    currentBranch: 'main',
    origin: 'absent',
    remote: null,
    enableGate: false,
    actionsAppId: 15368,
    labels: ['defect', 'limitation', 'request', 'question'],
    ...overrides,
  };
}

function steps(result: ReturnType<typeof planProvisioning>): PlannedStep[] {
  if (result.kind !== 'plan') throw new Error(`Expected a plan, got abort: ${result.reason}`);
  return result.steps;
}

const outcomes = (result: ReturnType<typeof planProvisioning>): Record<string, string> =>
  Object.fromEntries(steps(result).map((s) => [s.step, s.outcome]));

const changes = (result: ReturnType<typeof planProvisioning>): PlannedStep[] =>
  steps(result).filter((s) => s.outcome === 'create' || s.outcome === 'update');

describe('classifyRemote (FR-003 related rule)', () => {
  const facts = (overrides: Partial<RemoteFacts>): RemoteFacts => ({
    remoteMainSha: 'b'.repeat(40),
    remoteKnownLocally: true,
    remoteIsAncestorOfLocal: false,
    localIsAncestorOfRemote: false,
    originIsIntended: false,
    fetchError: null,
    ...overrides,
  });

  it('an empty main is related', () => {
    expect(classifyRemote(facts({ remoteMainSha: null }))).toBe('empty');
  });

  it('a remote head that is an ancestor of, or equal to, local main is related (behind or level)', () => {
    expect(classifyRemote(facts({ remoteIsAncestorOfLocal: true }))).toBe('behind-or-level');
  });

  it('asks for a fetch only when origin is the intended repository and the remote head is unknown', () => {
    expect(classifyRemote(facts({ remoteKnownLocally: false, originIsIntended: true }))).toBe(
      'needs-fetch',
    );
    expect(classifyRemote(facts({ remoteKnownLocally: false, originIsIntended: false }))).toBe(
      'unrelated',
    );
  });

  it('a remote ahead of local main is related only when origin is the intended repository', () => {
    expect(classifyRemote(facts({ localIsAncestorOfRemote: true, originIsIntended: true }))).toBe(
      'ahead',
    );
    expect(classifyRemote(facts({ localIsAncestorOfRemote: true, originIsIntended: false }))).toBe(
      'unrelated',
    );
  });

  it('diverged histories are not related', () => {
    expect(classifyRemote(facts({ originIsIntended: true }))).toBe('diverged');
  });

  it('a failed fetch is reported as such', () => {
    expect(
      classifyRemote(
        facts({ remoteKnownLocally: false, originIsIntended: true, fetchError: 'auth failed' }),
      ),
    ).toBe('fetch-failed');
  });
});

describe('isIntendedOrigin', () => {
  it.each([
    'https://github.com/octo/OutboundLens.git',
    'https://github.com/octo/OutboundLens',
    'https://github.com/Octo/outboundlens.git/',
    'git@github.com:octo/OutboundLens.git',
    'ssh://git@github.com/octo/OutboundLens.git',
  ])('accepts %s', (url) => {
    expect(isIntendedOrigin(url, 'octo', 'OutboundLens')).toBe(true);
  });

  it.each([
    'https://github.com/someone-else/OutboundLens.git',
    'https://github.com/octo/OutboundLens-fork.git',
    'https://gitlab.com/octo/OutboundLens.git',
  ])('rejects %s', (url) => {
    expect(isIntendedOrigin(url, 'octo', 'OutboundLens')).toBe(false);
  });
});

describe('planProvisioning (data-model.md RemoteRepository state machine)', () => {
  it('(a) no remote: create and push, then default branch, then the ruleset immediately after, then security settings', () => {
    const result = planProvisioning(input({ labels: [] }));
    expect(steps(result).map((s) => [s.step, s.outcome])).toEqual([
      ['repository', 'create'],
      ['default-branch', 'update'],
      ['ruleset', 'create'],
      ['vulnerability-alerts', 'update'],
      ['automated-security-fixes', 'update'],
      ['secret-scanning', 'update'],
      ['private-vulnerability-reporting', 'update'],
      ['codeql-default-setup', 'update'],
      ['label', 'create'],
      ['label', 'create'],
      ['label', 'create'],
      ['label', 'create'],
    ]);
    const create = steps(result)[0];
    expect(create?.createFromSource).toBe(true);
    // FR-004: nothing else touches main between the push and the ruleset.
    expect(steps(result).findIndex((s) => s.step === 'ruleset')).toBe(2);
  });

  it('(i) initial provisioning applies the base ruleset, without code_scanning', () => {
    const ruleset = steps(planProvisioning(input())).find((s) => s.step === 'ruleset');
    expect(ruleset?.rulesetPayload).toEqual(baseRuleset(15368));
  });

  it('(a) refuses to create from source when HEAD is not on main, because gh would push the current branch', () => {
    const result = planProvisioning(input({ currentBranch: 'feature' }));
    expect(result).toMatchObject({ kind: 'abort', exitCode: 2 });
  });

  it('(a) creates an empty repository and pushes when origin already names the intended repository but it is missing', () => {
    const result = planProvisioning(input({ origin: 'intended' }));
    expect(
      steps(result)
        .slice(0, 2)
        .map((s) => [s.step, s.outcome, s.createFromSource]),
    ).toEqual([
      ['repository', 'create', false],
      ['push', 'create', undefined],
    ]);
  });

  it('(b) related remote with an empty main: add origin, push and configure', () => {
    const result = planProvisioning(
      input({
        remote: {
          relation: 'empty',
          governance: governance({ rulesets: [], vulnerabilityAlerts: false }),
        },
      }),
    );
    expect(outcomes(result)).toMatchObject({
      repository: 'unchanged',
      origin: 'create',
      push: 'create',
      ruleset: 'create',
      'vulnerability-alerts': 'update',
    });
  });

  it('(c) related remote with an equal or ancestor head: no push; settings and ruleset reconciled', () => {
    const result = planProvisioning(
      input({
        origin: 'intended',
        remote: {
          relation: 'behind-or-level',
          governance: governance({
            automatedSecurityFixes: false,
            rulesets: [{ ...liveRuleset(), enforcement: 'evaluate' }],
          }),
        },
      }),
    );
    expect(outcomes(result)).toMatchObject({
      repository: 'unchanged',
      origin: 'unchanged',
      push: 'skip',
      'default-branch': 'unchanged',
      ruleset: 'update',
      'automated-security-fixes': 'update',
      'secret-scanning': 'unchanged',
    });
    expect(steps(result).find((s) => s.step === 'ruleset')?.rulesetId).toBe(42);
  });

  it('(c) a fully governed remote: every step unchanged or skipped (SC-002)', () => {
    const result = planProvisioning(
      input({
        origin: 'intended',
        remote: { relation: 'behind-or-level', governance: governance() },
      }),
    );
    expect(changes(result)).toEqual([]);
  });

  it.each(['unrelated', 'diverged'] as const)(
    '(d, m) %s remote: abort with exit 3 and no steps',
    (relation) => {
      const result = planProvisioning(
        input({ origin: 'intended', remote: { relation, governance: governance() } }),
      );
      expect(result).toMatchObject({ kind: 'abort', exitCode: 3 });
    },
  );

  it('(e) origin pointing elsewhere: abort with exit 3', () => {
    expect(planProvisioning(input({ origin: 'other' }))).toMatchObject({
      kind: 'abort',
      exitCode: 3,
    });
  });

  it('(n) a failed fetch: exit 1', () => {
    const result = planProvisioning(
      input({ origin: 'intended', remote: { relation: 'fetch-failed', governance: governance() } }),
    );
    expect(result).toMatchObject({ kind: 'abort', exitCode: 1 });
  });

  it('(l) remote ahead of local main (after merged PRs): no push; settings and ruleset reconciled', () => {
    const result = planProvisioning(
      input({
        origin: 'intended',
        remote: {
          relation: 'ahead',
          governance: governance({ privateVulnerabilityReporting: false }),
        },
      }),
    );
    expect(outcomes(result)).toMatchObject({
      push: 'skip',
      'private-vulnerability-reporting': 'update',
      ruleset: 'unchanged',
    });
  });

  describe('(f) resuming after each interruption point', () => {
    it('created, push failed: push, then configure', () => {
      const result = planProvisioning(
        input({
          origin: 'intended',
          remote: {
            relation: 'empty',
            governance: governance({
              rulesets: [],
              vulnerabilityAlerts: false,
              automatedSecurityFixes: false,
            }),
          },
        }),
      );
      expect(outcomes(result)).toMatchObject({
        origin: 'unchanged',
        push: 'create',
        ruleset: 'create',
      });
    });

    it('pushed, ruleset failed: create the ruleset and the rest', () => {
      const result = planProvisioning(
        input({
          origin: 'intended',
          remote: {
            relation: 'behind-or-level',
            governance: governance({
              rulesets: [],
              vulnerabilityAlerts: false,
              privateVulnerabilityReporting: false,
            }),
          },
        }),
      );
      expect(changes(result).map((s) => s.step)).toEqual([
        'ruleset',
        'vulnerability-alerts',
        'private-vulnerability-reporting',
      ]);
    });

    it('security settings applied in part: apply only the rest', () => {
      const g = governance({ codeScanningDefaultSetup: 'configured' });
      g.repository.secretScanningPushProtection = false;
      const result = planProvisioning(
        input({ origin: 'intended', remote: { relation: 'behind-or-level', governance: g } }),
      );
      expect(changes(result).map((s) => s.step)).toEqual([
        'secret-scanning',
        'codeql-default-setup',
      ]);
    });
  });

  describe('the feedback labels (Feature 10, spec FR-025)', () => {
    const governed = (labels: string[]): PlanInput =>
      input({
        origin: 'intended',
        remote: { relation: 'behind-or-level', governance: governance() },
        labels,
      });

    it('creates only the missing labels and changes nothing else', () => {
      const result = planProvisioning(governed(['bug', 'Question', 'request']));
      expect(changes(result).map((s) => [s.step, s.outcome, s.detail])).toEqual([
        ['label', 'create', 'defect'],
        ['label', 'create', 'limitation'],
      ]);
    });

    it('changes nothing when all four exist', () => {
      expect(
        changes(planProvisioning(governed(['defect', 'limitation', 'request', 'question']))),
      ).toEqual([]);
    });
  });

  it('(h) rejects an invalid RemoteRepository.name', () => {
    expect(planProvisioning(input({ name: 'bad name!' }))).toMatchObject({
      kind: 'abort',
      exitCode: 1,
    });
    expect(validateRepositoryName('x'.repeat(101))).not.toBeNull();
    expect(validateRepositoryName('OutboundLens')).toBeNull();
    expect(validateRepositoryName('a.b_c-d')).toBeNull();
  });

  it('refuses a related remote that is not public (unsafe target)', () => {
    const g = governance();
    g.repository.visibility = 'private';
    const result = planProvisioning(
      input({ origin: 'intended', remote: { relation: 'behind-or-level', governance: g } }),
    );
    expect(result).toMatchObject({ kind: 'abort', exitCode: 3 });
  });

  it('refuses more than one main-protection ruleset', () => {
    const g = governance({
      rulesets: [liveRuleset(baseRuleset(), 1), liveRuleset(baseRuleset(), 2)],
    });
    const result = planProvisioning(
      input({ origin: 'intended', remote: { relation: 'behind-or-level', governance: g } }),
    );
    expect(result).toMatchObject({ kind: 'abort', exitCode: 1 });
  });

  describe('code-scanning gate (research R8)', () => {
    it('(j) --enable-code-scanning-gate without a completed CodeQL analysis on main: refused', () => {
      const result = planProvisioning(
        input({
          origin: 'intended',
          enableGate: true,
          remote: { relation: 'ahead', governance: governance() },
        }),
      );
      expect(result).toMatchObject({ kind: 'abort', exitCode: 2 });
      if (result.kind === 'abort') expect(result.reason).toMatch(/CodeQL analysis/);
    });

    it('(j) --enable-code-scanning-gate on a new repository: refused', () => {
      expect(planProvisioning(input({ enableGate: true }))).toMatchObject({
        kind: 'abort',
        exitCode: 2,
      });
    });

    it('(k) --enable-code-scanning-gate with an analysis: the ruleset is updated to the gated payload', () => {
      const result = planProvisioning(
        input({
          origin: 'intended',
          enableGate: true,
          remote: { relation: 'ahead', governance: governance({ codeqlAnalysisOnMain: true }) },
        }),
      );
      const ruleset = steps(result).find((s) => s.step === 'ruleset');
      expect(ruleset).toMatchObject({ outcome: 'update', rulesetId: 42 });
      expect(ruleset?.rulesetPayload).toEqual(gatedRuleset(15368));
    });

    it('(k) a re-run with the gate already on reports the ruleset unchanged', () => {
      const g = governance({ codeqlAnalysisOnMain: true, rulesets: [liveRuleset(gatedRuleset())] });
      const withFlag = planProvisioning(
        input({
          origin: 'intended',
          enableGate: true,
          remote: { relation: 'ahead', governance: g },
        }),
      );
      expect(outcomes(withFlag)['ruleset']).toBe('unchanged');
    });

    it('a re-run without the flag never removes an existing gate', () => {
      const g = governance({ codeqlAnalysisOnMain: true, rulesets: [liveRuleset(gatedRuleset())] });
      const result = planProvisioning(
        input({ origin: 'intended', remote: { relation: 'ahead', governance: g } }),
      );
      expect(outcomes(result)['ruleset']).toBe('unchanged');
    });
  });

  it('uses the runtime-resolved GitHub Actions app ID in the ruleset', () => {
    const ruleset = steps(planProvisioning(input({ actionsAppId: 777 }))).find(
      (s) => s.step === 'ruleset',
    );
    expect(ruleset?.rulesetPayload).toEqual(baseRuleset(777));
  });

  it('updates a ruleset bound to the wrong app ID', () => {
    const result = planProvisioning(
      input({
        origin: 'intended',
        actionsAppId: 777,
        remote: { relation: 'ahead', governance: governance() },
      }),
    );
    expect(outcomes(result)['ruleset']).toBe('update');
  });
});
