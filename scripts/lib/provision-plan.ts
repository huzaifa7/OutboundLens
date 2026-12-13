import {
  baseRuleset,
  expectedRepository,
  expectedSecurity,
  gatedRuleset,
  REPOSITORY_NAME_PATTERN,
  type RulesetPayload,
  FEEDBACK_KINDS,
} from './governance-spec.ts';
import {
  hasCodeScanningRule,
  rulesetMatches,
  type ObservedGovernance,
} from './governance-state.ts';

/**
 * Pure provisioning logic: classifies an existing remote (FR-003) and turns the detected state
 * into an ordered list of steps (data-model.md §1.1 state machine). No I/O happens here.
 */

/** RemoteRepository.name (data-model.md §1.1). Returns an error message, or null when valid. */
export function validateRepositoryName(name: string): string | null {
  return REPOSITORY_NAME_PATTERN.test(name)
    ? null
    : `Invalid repository name "${name}": it must match ${REPOSITORY_NAME_PATTERN.source}.`;
}

/** True when `url` is the GitHub repository `owner/name` (HTTPS or SSH form). */
export function isIntendedOrigin(url: string, owner: string, name: string): boolean {
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(
      url.trim(),
    );
  if (match === null) return false;
  return (
    match[1]?.toLowerCase() === owner.toLowerCase() &&
    match[2]?.toLowerCase() === name.toLowerCase()
  );
}

export interface RemoteFacts {
  /** The remote `main` SHA, or null when the remote has no `main`. */
  remoteMainSha: string | null;
  remoteKnownLocally: boolean;
  remoteIsAncestorOfLocal: boolean;
  localIsAncestorOfRemote: boolean;
  originIsIntended: boolean;
  fetchError: string | null;
}

export type RemoteRelation =
  'empty' | 'behind-or-level' | 'ahead' | 'diverged' | 'unrelated' | 'needs-fetch' | 'fetch-failed';

/** The FR-003 related rule. */
export function classifyRemote(facts: RemoteFacts): RemoteRelation {
  if (facts.remoteMainSha === null) return 'empty';
  if (!facts.remoteKnownLocally) {
    // A fetch is only ever made from the intended repository.
    if (!facts.originIsIntended) return 'unrelated';
    return facts.fetchError === null ? 'needs-fetch' : 'fetch-failed';
  }
  if (facts.remoteIsAncestorOfLocal) return 'behind-or-level';
  if (!facts.originIsIntended) return 'unrelated';
  return facts.localIsAncestorOfRemote ? 'ahead' : 'diverged';
}

/** The exit-3 reason for an unrelated or diverged remote, or null when the remote is related. */
export function unsafeRelationReason(relation: RemoteRelation, full: string): string | null {
  if (relation === 'unrelated')
    return `${full} exists but is unrelated to the local repository. Nothing was changed.`;
  if (relation === 'diverged')
    return `${full} main and local main have diverged histories. Nothing was changed.`;
  return null;
}

export type StepName =
  | 'repository'
  | 'origin'
  | 'push'
  | 'default-branch'
  | 'ruleset'
  | 'vulnerability-alerts'
  | 'automated-security-fixes'
  | 'secret-scanning'
  | 'private-vulnerability-reporting'
  | 'codeql-default-setup'
  | 'label';

export type StepOutcome = 'create' | 'update' | 'unchanged' | 'skip';

export interface PlannedStep {
  step: StepName;
  outcome: StepOutcome;
  detail: string;
  /** For `repository`: create from the local source with `--push` (true), or empty (false). */
  createFromSource?: boolean;
  rulesetPayload?: RulesetPayload;
  rulesetId?: number;
}

export type OriginState = 'absent' | 'intended' | 'other';

export interface PlanInput {
  owner: string;
  name: string;
  currentBranch: string | null;
  origin: OriginState;
  originUrl?: string;
  /** null when the remote repository does not exist. */
  remote: { relation: RemoteRelation; governance: ObservedGovernance } | null;
  enableGate: boolean;
  actionsAppId: number;
  /** The names of the labels the repository has; empty when it does not exist. */
  labels: readonly string[];
}

export type PlanResult =
  { kind: 'plan'; steps: PlannedStep[] } | { kind: 'abort'; exitCode: 1 | 2 | 3; reason: string };

const abort = (exitCode: 1 | 2 | 3, reason: string): PlanResult => ({
  kind: 'abort',
  exitCode,
  reason,
});

const NO_ANALYSIS =
  '--enable-code-scanning-gate needs a completed CodeQL analysis on main. Merge the first pull request, wait for the CodeQL run on main to finish, then re-run.';

function settingStep(step: StepName, current: boolean, detail: string): PlannedStep {
  return { step, outcome: current ? 'unchanged' : 'update', detail };
}

export function planProvisioning(input: PlanInput): PlanResult {
  const nameError = validateRepositoryName(input.name);
  if (nameError !== null) return abort(1, nameError);
  const full = `${input.owner}/${input.name}`;

  if (input.origin === 'other') {
    return abort(
      3,
      `Local origin points to ${input.originUrl ?? 'another repository'}, not ${full}. Nothing was changed.`,
    );
  }

  const steps: PlannedStep[] = [];
  const remote = input.remote;

  // 1. Repository, origin and push.
  if (remote === null) {
    if (input.enableGate) return abort(2, NO_ANALYSIS);
    if (input.origin === 'intended') {
      steps.push({
        step: 'repository',
        outcome: 'create',
        detail: `${full} (public, empty)`,
        createFromSource: false,
      });
      steps.push({ step: 'push', outcome: 'create', detail: 'main → origin' });
    } else {
      if (input.currentBranch !== 'main') {
        return abort(
          2,
          `Check out main before provisioning (current branch: ${input.currentBranch ?? 'none'}); gh pushes the current branch.`,
        );
      }
      steps.push({
        step: 'repository',
        outcome: 'create',
        detail: `${full} (public), origin, push main`,
        createFromSource: true,
      });
    }
  } else {
    const unsafe = unsafeRelationReason(remote.relation, full);
    if (unsafe !== null) return abort(3, unsafe);
    if (remote.relation === 'fetch-failed' || remote.relation === 'needs-fetch') {
      return abort(1, 'Could not fetch origin main to compare histories. Nothing was changed.');
    }
    if (remote.governance.repository.visibility !== expectedRepository.visibility) {
      return abort(
        3,
        `${full} exists but is ${remote.governance.repository.visibility}; F0 requires a public repository. Change its visibility deliberately, then re-run.`,
      );
    }
    steps.push({
      step: 'repository',
      outcome: 'unchanged',
      detail: `${full} exists (${remote.relation})`,
    });
    steps.push(
      input.origin === 'absent'
        ? { step: 'origin', outcome: 'create', detail: remote.governance.repository.cloneUrl }
        : { step: 'origin', outcome: 'unchanged', detail: 'origin is the intended repository' },
    );
    steps.push(
      remote.relation === 'empty'
        ? { step: 'push', outcome: 'create', detail: 'main → origin' }
        : {
            step: 'push',
            outcome: 'skip',
            detail: `remote main is ${remote.relation}; never pushed by provisioning`,
          },
    );
  }

  const g = remote?.governance;

  // 2. Default branch, then the ruleset immediately after (FR-004).
  steps.push(
    g === undefined
      ? { step: 'default-branch', outcome: 'update', detail: 'main' }
      : settingStep(
          'default-branch',
          g.repository.defaultBranch === expectedRepository.defaultBranch,
          'main',
        ),
  );

  const existing = g?.rulesets ?? [];
  if (existing.length > 1) {
    return abort(
      1,
      `${full} has ${String(existing.length)} rulesets named main-protection; remove the duplicates, then re-run.`,
    );
  }
  const current = existing[0];
  const gateOn = current !== undefined && hasCodeScanningRule(current);
  if (input.enableGate && !gateOn && g?.codeqlAnalysisOnMain !== true) return abort(2, NO_ANALYSIS);
  const gated = input.enableGate || gateOn;
  const payload = gated ? gatedRuleset(input.actionsAppId) : baseRuleset(input.actionsAppId);
  const which = gated ? 'gated (with code_scanning)' : 'base (code_scanning pending)';
  if (current === undefined) {
    steps.push({
      step: 'ruleset',
      outcome: 'create',
      detail: `main-protection, ${which}`,
      rulesetPayload: payload,
    });
  } else {
    const id = Number(current['id']);
    steps.push({
      step: 'ruleset',
      outcome: rulesetMatches(payload, current) ? 'unchanged' : 'update',
      detail: `main-protection, ${which}`,
      rulesetPayload: payload,
      rulesetId: id,
    });
  }

  // 3. Security settings.
  steps.push(
    settingStep(
      'vulnerability-alerts',
      g?.vulnerabilityAlerts === expectedSecurity.vulnerabilityAlerts,
      'enabled',
    ),
    settingStep(
      'automated-security-fixes',
      g?.automatedSecurityFixes === expectedSecurity.automatedSecurityFixes,
      'enabled',
    ),
    settingStep(
      'secret-scanning',
      g?.repository.secretScanning === expectedSecurity.secretScanning &&
        g.repository.secretScanningPushProtection === expectedSecurity.secretScanningPushProtection,
      'secret scanning and push protection enabled',
    ),
    settingStep(
      'private-vulnerability-reporting',
      g?.privateVulnerabilityReporting === expectedSecurity.privateVulnerabilityReporting,
      'enabled',
    ),
    settingStep(
      'codeql-default-setup',
      g?.codeScanningDefaultSetup === expectedSecurity.codeScanningDefaultSetup,
      'not-configured (advanced workflow is used)',
    ),
  );

  // 4. The labels of the feedback forms. Label names are case-insensitive on GitHub.
  const have = new Set(input.labels.map((label) => label.toLowerCase()));
  steps.push(
    ...FEEDBACK_KINDS.map((label): PlannedStep => ({
      step: 'label',
      outcome: have.has(label) ? 'unchanged' : 'create',
      detail: label,
    })),
  );
  return { kind: 'plan', steps };
}
