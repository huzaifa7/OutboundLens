import type { GitHubClient, RepositoryInfo } from './github-client.ts';
import { CODE_SCANNING_RULE_TYPE, RULESET_NAME, type RulesetPayload } from './governance-spec.ts';

/** The live governance state of a repository, read with GET calls only. */
export interface ObservedGovernance {
  repository: RepositoryInfo;
  vulnerabilityAlerts: boolean;
  automatedSecurityFixes: boolean;
  privateVulnerabilityReporting: boolean;
  codeScanningDefaultSetup: string;
  /** Every ruleset named main-protection, in full. */
  rulesets: Record<string, unknown>[];
  codeqlAnalysisOnMain: boolean;
}

export async function readGovernance(
  client: GitHubClient,
  owner: string,
  name: string,
  repository: RepositoryInfo,
): Promise<ObservedGovernance> {
  const summaries = (await client.listRulesets(owner, name)).filter((r) => r.name === RULESET_NAME);
  const rulesets: Record<string, unknown>[] = [];
  for (const summary of summaries) rulesets.push(await client.getRuleset(owner, name, summary.id));
  return {
    repository,
    vulnerabilityAlerts: await client.getVulnerabilityAlerts(owner, name),
    automatedSecurityFixes: await client.getAutomatedSecurityFixes(owner, name),
    privateVulnerabilityReporting: await client.getPrivateVulnerabilityReporting(owner, name),
    codeScanningDefaultSetup: await client.getCodeScanningDefaultSetup(owner, name),
    rulesets,
    codeqlAnalysisOnMain: await client.hasCodeQlAnalysisOnMain(owner, name),
  };
}

export interface LiveRule {
  type: string;
  parameters?: Record<string, unknown>;
}

export function rulesOf(ruleset: Record<string, unknown>): LiveRule[] {
  const rules = ruleset['rules'];
  return Array.isArray(rules) ? (rules as LiveRule[]) : [];
}

export function findRule(ruleset: Record<string, unknown>, type: string): LiveRule | undefined {
  return rulesOf(ruleset).find((r) => r.type === type);
}

export function hasCodeScanningRule(ruleset: Record<string, unknown>): boolean {
  return findRule(ruleset, CODE_SCANNING_RULE_TYPE) !== undefined;
}

function sortKey(value: unknown): string {
  if (value !== null && typeof value === 'object') {
    const r = value as Record<string, unknown>;
    for (const key of ['type', 'context', 'tool']) {
      if (typeof r[key] === 'string') return r[key];
    }
  }
  return JSON.stringify(value);
}

/**
 * True when every field of `expected` is present with an equal value in `actual`. Server-added
 * fields in `actual` are ignored, and arrays are compared as sets keyed by type/context/tool.
 */
export function containsSubset(expected: unknown, actual: unknown): boolean {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    const bySortKey = (x: unknown, y: unknown): number => sortKey(x).localeCompare(sortKey(y));
    const e = (expected as unknown[]).slice().sort(bySortKey);
    const a = (actual as unknown[]).slice().sort(bySortKey);
    return e.every((item, i) => containsSubset(item, a[i]));
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) return false;
    return Object.entries(expected).every(([key, value]) =>
      containsSubset(value, (actual as Record<string, unknown>)[key]),
    );
  }
  return expected === actual;
}

export function rulesetMatches(desired: RulesetPayload, actual: Record<string, unknown>): boolean {
  return containsSubset(desired, actual);
}
