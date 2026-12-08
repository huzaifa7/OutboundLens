import process from 'node:process';
import { parseArgs } from './lib/args.ts';
import { createCommandRunner, type CommandRunner } from './lib/command-runner.ts';
import { GitHubApiError, GitHubClient } from './lib/github-client.ts';
import {
  CODE_SCANNING_RULE_TYPE,
  DEFAULT_REPOSITORY_NAME,
  expectedRepository,
  expectedSecurity,
  gatedRuleset,
  REQUIRED_CHECKS,
  RULESET_NAME,
} from './lib/governance-spec.ts';
import {
  containsSubset,
  findRule,
  readGovernance,
  type ObservedGovernance,
} from './lib/governance-state.ts';
import { isMain } from './lib/is-main.ts';

/** Read-only governance verification (FR-012a, contracts/repository-governance.md). */

export type LineStatus = 'PASS' | 'FAIL' | 'PENDING';

export interface VerificationLine {
  status: LineStatus;
  setting: string;
  expected: string;
  actual: string;
}

const show = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

function check(
  setting: string,
  expected: unknown,
  actual: unknown,
  passed?: boolean,
): VerificationLine {
  const ok = passed ?? JSON.stringify(expected) === JSON.stringify(actual);
  return { status: ok ? 'PASS' : 'FAIL', setting, expected: show(expected), actual: show(actual) };
}

const enabled = (value: boolean): string => (value ? 'enabled' : 'disabled');

/** Compares the observed state with the governance spec. Pure: no I/O. */
export function evaluateGovernance(
  observed: ObservedGovernance,
  actionsAppId: number,
): VerificationLine[] {
  const { repository: repo } = observed;
  const lines: VerificationLine[] = [
    check('visibility', expectedRepository.visibility, repo.visibility),
    check('default_branch', expectedRepository.defaultBranch, repo.defaultBranch),
    check('licence', expectedRepository.licence, repo.licence ?? 'none'),
    check(
      'vulnerability_alerts',
      enabled(expectedSecurity.vulnerabilityAlerts),
      enabled(observed.vulnerabilityAlerts),
    ),
    check(
      'automated_security_fixes',
      enabled(expectedSecurity.automatedSecurityFixes),
      enabled(observed.automatedSecurityFixes),
    ),
    check(
      'secret_scanning',
      enabled(expectedSecurity.secretScanning),
      enabled(repo.secretScanning),
    ),
    check(
      'secret_scanning_push_protection',
      enabled(expectedSecurity.secretScanningPushProtection),
      enabled(repo.secretScanningPushProtection),
    ),
    check(
      'private_vulnerability_reporting',
      enabled(expectedSecurity.privateVulnerabilityReporting),
      enabled(observed.privateVulnerabilityReporting),
    ),
    check(
      'code_scanning_default_setup',
      expectedSecurity.codeScanningDefaultSetup,
      observed.codeScanningDefaultSetup,
    ),
    check(
      `ruleset ${RULESET_NAME}`,
      'exactly 1',
      `${String(observed.rulesets.length)} found`,
      observed.rulesets.length === 1,
    ),
  ];
  const ruleset = observed.rulesets[0];
  if (observed.rulesets.length !== 1 || ruleset === undefined) return lines;

  const desired = gatedRuleset(actionsAppId);
  lines.push(
    check('ruleset.enforcement', desired.enforcement, ruleset['enforcement']),
    check('ruleset.target', desired.target, ruleset['target']),
    check(
      'ruleset.conditions',
      desired.conditions,
      ruleset['conditions'],
      containsSubset(desired.conditions, ruleset['conditions']),
    ),
    check('ruleset.bypass_actors', [], ruleset['bypass_actors'] ?? []),
  );

  for (const type of ['deletion', 'non_fast_forward']) {
    lines.push(
      check(
        `rule ${type}`,
        'present',
        findRule(ruleset, type) === undefined ? 'absent' : 'present',
      ),
    );
  }

  const pullRequest = findRule(ruleset, 'pull_request');
  lines.push(
    check(
      'rule pull_request.required_approving_review_count',
      0,
      pullRequest?.parameters?.['required_approving_review_count'] ?? 'absent',
    ),
  );

  const statusChecks = findRule(ruleset, 'required_status_checks');
  const checks = (statusChecks?.parameters?.['required_status_checks'] ?? []) as {
    context?: string;
    integration_id?: number;
  }[];
  const contexts = checks.map((c) => c.context ?? '').sort();
  lines.push(
    check('rule required_status_checks.contexts', [...REQUIRED_CHECKS].sort(), contexts),
    check(
      'rule required_status_checks.strict',
      false,
      statusChecks?.parameters?.['strict_required_status_checks_policy'] ?? 'absent',
    ),
  );
  for (const name of REQUIRED_CHECKS) {
    const bound = checks.find((c) => c.context === name);
    const actual = bound === undefined ? 'absent' : (bound.integration_id ?? 'any source');
    lines.push(check(`rule required_status_checks.integration_id ${name}`, actionsAppId, actual));
  }

  const desiredScanning = desired.rules.find((r) => r.type === CODE_SCANNING_RULE_TYPE);
  const scanning = findRule(ruleset, CODE_SCANNING_RULE_TYPE);
  const expectedGate = 'CodeQL rule (security >= high_or_higher, alerts >= errors)';
  if (scanning === undefined) {
    lines.push(
      observed.codeqlAnalysisOnMain
        ? {
            status: 'FAIL',
            setting: 'code_scanning gate',
            expected: expectedGate,
            actual: 'absent',
          }
        : {
            status: 'PENDING',
            setting: 'code_scanning gate',
            expected: expectedGate,
            actual: 'absent; main has no completed CodeQL analysis yet',
          },
    );
  } else {
    lines.push(
      check(
        'code_scanning gate',
        expectedGate,
        containsSubset(desiredScanning, scanning) ? expectedGate : show(scanning.parameters),
      ),
    );
  }
  return lines;
}

export function formatLine(line: VerificationLine): string {
  return `${line.status} ${line.setting}: expected ${line.expected}, actual ${line.actual}`;
}

export async function runVerify(
  runner: CommandRunner,
  argv: readonly string[],
  print: (line: string) => void,
): Promise<number> {
  const args = parseArgs(argv, { values: ['--owner', '--name'], flags: [] });
  if (!args.ok) {
    print(`ERROR ${args.error}. Usage: verify:github -- [--owner <login|org>] [--name <repo>]`);
    return 1;
  }
  const client = new GitHubClient(runner);
  try {
    const owner = args.values['--owner'] ?? (await client.currentUser()).login;
    const name = args.values['--name'] ?? DEFAULT_REPOSITORY_NAME;
    const repository = await client.getRepository(owner, name);
    if (repository === null) {
      print(
        formatLine({
          status: 'FAIL',
          setting: 'repository',
          expected: `${owner}/${name} to exist`,
          actual: 'not found',
        }),
      );
      return 1;
    }
    const observed = await readGovernance(client, owner, name, repository);
    const lines = evaluateGovernance(observed, await client.actionsAppId());
    for (const line of lines) print(formatLine(line));
    return lines.some((l) => l.status === 'FAIL') ? 1 : 0;
  } catch (error) {
    const message = error instanceof GitHubApiError ? error.message : String(error);
    print(`ERROR ${message}`);
    return 1;
  }
}

if (isMain(import.meta.url)) {
  process.exitCode = await runVerify(createCommandRunner(), process.argv.slice(2), (line) => {
    console.log(line);
  });
}
