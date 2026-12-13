/**
 * The single source of truth for repository governance (contracts/repository-governance.md,
 * data-model.md §1). The provisioning script applies these values; the verification script
 * asserts them against the live repository.
 */

/** RequiredCheck.name — the stable required-check names (FR-012). */
export const REQUIRED_CHECKS = ['ci-required', 'codeql-required', 'dependency-review'] as const;
export type RequiredCheckName = (typeof REQUIRED_CHECKS)[number];

/** The GitHub Actions app ID. verify:github resolves it at runtime rather than trusting this value. */
export const GITHUB_ACTIONS_APP_ID = 15368;

export const RULESET_NAME = 'main-protection';

/** RemoteRepository.visibility, .defaultBranch and .licence (GitHub's licence key). */
export const expectedRepository = {
  visibility: 'public',
  defaultBranch: 'main',
  licence: 'apache-2.0',
} as const;

/** SecuritySettings (data-model.md §1.3). */
export const expectedSecurity = {
  vulnerabilityAlerts: true,
  automatedSecurityFixes: true,
  secretScanning: true,
  secretScanningPushProtection: true,
  privateVulnerabilityReporting: true,
  codeScanningDefaultSetup: 'not-configured',
} as const;

export interface RulesetRule {
  type: string;
  parameters?: Record<string, unknown>;
}

/** BranchRuleset (data-model.md §1.2), in the shape of the GitHub rulesets API payload. */
export interface RulesetPayload {
  name: string;
  target: 'branch';
  enforcement: 'active';
  bypass_actors: unknown[];
  conditions: { ref_name: { include: string[]; exclude: string[] } };
  rules: RulesetRule[];
}

export const CODE_SCANNING_RULE_TYPE = 'code_scanning';

/** The base ruleset: every rule except code_scanning (research R8, applied at provisioning). */
export function baseRuleset(actionsAppId: number = GITHUB_ACTIONS_APP_ID): RulesetPayload {
  return {
    name: RULESET_NAME,
    target: 'branch',
    enforcement: 'active',
    bypass_actors: [],
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: 0,
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
        },
      },
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: false,
          required_status_checks: REQUIRED_CHECKS.map((context) => ({
            context,
            integration_id: actionsAppId,
          })),
        },
      },
    ],
  };
}

/** The gated ruleset: base plus the CodeQL code_scanning rule (FR-009, research R8). */
export function gatedRuleset(actionsAppId: number = GITHUB_ACTIONS_APP_ID): RulesetPayload {
  const ruleset = baseRuleset(actionsAppId);
  ruleset.rules.push({
    type: CODE_SCANNING_RULE_TYPE,
    parameters: {
      code_scanning_tools: [
        { tool: 'CodeQL', security_alerts_threshold: 'high_or_higher', alerts_threshold: 'errors' },
      ],
    },
  });
  return ruleset;
}

/** RemoteRepository.name rule (data-model.md §1.1). */
export const REPOSITORY_NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
export const DEFAULT_REPOSITORY_NAME = 'OutboundLens';

/** One label per kind of feedback; the issue forms in .github/ISSUE_TEMPLATE/ apply them. */
export const FEEDBACK_KINDS = ['defect', 'limitation', 'request', 'question'] as const;
