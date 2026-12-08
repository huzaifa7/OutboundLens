import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  baseRuleset,
  expectedRepository,
  expectedSecurity,
  gatedRuleset,
  GITHUB_ACTIONS_APP_ID,
  REQUIRED_CHECKS,
  RULESET_NAME,
} from '../../scripts/lib/governance-spec.ts';

const contractPath = resolve(
  import.meta.dirname,
  '../../specs/001-repo-extension-foundation/contracts/repository-governance.md',
);

function contractRuleset(): unknown {
  const text = readFileSync(contractPath, 'utf8');
  const block = /```json\r?\n([\s\S]*?)```/.exec(text)?.[1];
  if (block === undefined) throw new Error('No JSON block in the governance contract');
  return JSON.parse(block);
}

describe('governance spec (single source of truth)', () => {
  it('gated ruleset deep-equals the payload in contracts/repository-governance.md', () => {
    expect(gatedRuleset()).toEqual(contractRuleset());
  });

  it('base ruleset is the gated ruleset without the code_scanning rule (research R8)', () => {
    const gated = gatedRuleset();
    const base = baseRuleset();
    expect(base.rules.map((r) => r.type)).toEqual([
      'deletion',
      'non_fast_forward',
      'pull_request',
      'required_status_checks',
    ]);
    expect({ ...base, rules: [...base.rules, gated.rules[4]] }).toEqual(gated);
  });

  it('binds required checks to the given GitHub Actions app ID', () => {
    const rule = baseRuleset(999).rules.find((r) => r.type === 'required_status_checks');
    expect(rule?.parameters).toMatchObject({
      required_status_checks: REQUIRED_CHECKS.map((context) => ({ context, integration_id: 999 })),
    });
  });

  it('BranchRuleset: target, enforcement, empty bypass_actors, name', () => {
    const ruleset = gatedRuleset();
    expect(RULESET_NAME).toBe('main-protection');
    expect(ruleset.name).toBe('main-protection');
    expect(ruleset.target).toBe('branch');
    expect(ruleset.enforcement).toBe('active');
    expect(ruleset.bypass_actors).toEqual([]);
    expect(ruleset.conditions).toEqual({ ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } });
  });

  it('RequiredCheck.name values are stable', () => {
    expect(REQUIRED_CHECKS).toEqual(['ci-required', 'codeql-required', 'dependency-review']);
    expect(GITHUB_ACTIONS_APP_ID).toBe(15368);
  });

  it('RemoteRepository: visibility, default branch and licence', () => {
    expect(expectedRepository).toEqual({
      visibility: 'public',
      defaultBranch: 'main',
      licence: 'apache-2.0',
    });
  });

  it('SecuritySettings: every control enabled, CodeQL default setup not configured', () => {
    expect(expectedSecurity).toEqual({
      vulnerabilityAlerts: true,
      automatedSecurityFixes: true,
      secretScanning: true,
      secretScanningPushProtection: true,
      privateVulnerabilityReporting: true,
      codeScanningDefaultSetup: 'not-configured',
    });
  });

  it('returns independent copies so callers cannot mutate the spec', () => {
    const first = gatedRuleset();
    first.bypass_actors.push({ actor_id: 1 });
    expect(gatedRuleset().bypass_actors).toEqual([]);
  });
});
