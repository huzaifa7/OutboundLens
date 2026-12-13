import process from 'node:process';
import { parseArgs } from './lib/args.ts';
import { createCommandRunner, type CommandRunner } from './lib/command-runner.ts';
import { Git, GitError } from './lib/git.ts';
import { GitHubApiError, GitHubClient } from './lib/github-client.ts';
import { DEFAULT_REPOSITORY_NAME } from './lib/governance-spec.ts';
import { readGovernance } from './lib/governance-state.ts';
import { isMain } from './lib/is-main.ts';
import {
  classifyRemote,
  isIntendedOrigin,
  planProvisioning,
  validateRepositoryName,
  type OriginState,
  type PlanInput,
  type PlannedStep,
  type RemoteFacts,
  type RemoteRelation,
  unsafeRelationReason,
} from './lib/provision-plan.ts';

/**
 * Idempotent provisioning of the governed OutboundLens repository (FR-001 to FR-004,
 * research R13). Exit codes: 0 success, 1 failure, 2 missing prerequisite, 3 unsafe target.
 */

const REQUIRED_SCOPES = ['repo', 'workflow'];
const USAGE =
  'Usage: provision:github -- [--owner <login|org>] [--name <repo>] [--dry-run] [--enable-code-scanning-gate]';

class Stop extends Error {
  readonly exitCode: number;
  constructor(exitCode: number, message: string) {
    super(message);
    this.exitCode = exitCode;
  }
}

const PAST: Record<string, string> = {
  create: 'created',
  update: 'updated',
  unchanged: 'unchanged',
  skip: 'skipped',
};
const pad = (word: string): string => word.padEnd(10);

function summary(step: PlannedStep, dryRun: boolean): string {
  const changes = step.outcome === 'create' || step.outcome === 'update';
  const verb = dryRun && changes ? `would ${step.outcome}` : (PAST[step.outcome] ?? step.outcome);
  return `${pad(verb)} ${step.step}: ${step.detail}`;
}

async function checkPrerequisites(client: GitHubClient, git: Git): Promise<void> {
  if (!(await client.isInstalled())) {
    throw new Stop(
      2,
      'The GitHub CLI (gh) is not installed. Install it from https://cli.github.com/.',
    );
  }
  const auth = await client.authStatus();
  if (!auth.authenticated) {
    throw new Stop(
      2,
      'gh is not authenticated with github.com. Run: gh auth login -s repo,workflow',
    );
  }
  if (auth.scopes === null) {
    throw new Stop(
      2,
      'Could not determine the gh token scopes. Log in with an OAuth token that has the repo and workflow scopes: gh auth login -s repo,workflow',
    );
  }
  const missing = REQUIRED_SCOPES.filter((s) => !auth.scopes?.includes(s));
  if (missing.length > 0) {
    throw new Stop(
      2,
      `gh is missing token scope(s): ${missing.join(', ')}. Run: gh auth refresh -s repo,workflow`,
    );
  }
  if ((await git.version()) === null) {
    throw new Stop(2, 'Git is not installed. See docs/development.md.');
  }
}

async function detectRelation(
  git: Git,
  cloneUrl: string,
  localMain: string,
  originIsIntended: boolean,
): Promise<RemoteRelation> {
  const remoteMainSha = await git.remoteMainSha(cloneUrl);
  const facts: RemoteFacts = {
    remoteMainSha,
    remoteKnownLocally: false,
    remoteIsAncestorOfLocal: false,
    localIsAncestorOfRemote: false,
    originIsIntended,
    fetchError: null,
  };
  const fillAncestry = async (sha: string): Promise<void> => {
    facts.remoteKnownLocally = await git.commitExists(sha);
    if (facts.remoteKnownLocally) {
      facts.remoteIsAncestorOfLocal = await git.isAncestor(sha, localMain);
      if (!facts.remoteIsAncestorOfLocal)
        facts.localIsAncestorOfRemote = await git.isAncestor(localMain, sha);
    }
  };
  if (remoteMainSha !== null) await fillAncestry(remoteMainSha);
  let relation = classifyRemote(facts);
  if (relation === 'needs-fetch' && remoteMainSha !== null) {
    try {
      await git.fetchRemoteMain();
      await fillAncestry(remoteMainSha);
      if (!facts.remoteKnownLocally)
        facts.fetchError = 'the fetched origin/main does not contain the remote head';
    } catch (error) {
      facts.fetchError = error instanceof Error ? error.message : String(error);
    }
    relation = classifyRemote(facts);
    if (relation === 'fetch-failed') {
      throw new Stop(
        1,
        `Could not fetch origin main: ${facts.fetchError ?? 'unknown error'}. Nothing was changed.`,
      );
    }
  }
  return relation;
}

async function execute(
  step: PlannedStep,
  client: GitHubClient,
  git: Git,
  owner: string,
  name: string,
): Promise<void> {
  switch (step.step) {
    case 'repository':
      if (step.createFromSource === true) await client.createRepository(owner, name);
      else await client.createEmptyRepository(owner, name);
      return;
    case 'origin':
      await git.addOrigin(step.detail);
      return;
    case 'push':
      await git.pushMain();
      return;
    case 'default-branch':
      await client.setDefaultBranch(owner, name, 'main');
      return;
    case 'ruleset':
      if (step.rulesetPayload === undefined) throw new Error('ruleset step without a payload');
      if (step.rulesetId === undefined)
        await client.createRuleset(owner, name, step.rulesetPayload);
      else await client.updateRuleset(owner, name, step.rulesetId, step.rulesetPayload);
      return;
    case 'vulnerability-alerts':
      await client.enableVulnerabilityAlerts(owner, name);
      return;
    case 'automated-security-fixes':
      await client.enableAutomatedSecurityFixes(owner, name);
      return;
    case 'secret-scanning':
      await client.enableSecretScanning(owner, name);
      return;
    case 'private-vulnerability-reporting':
      await client.enablePrivateVulnerabilityReporting(owner, name);
      return;
    case 'codeql-default-setup':
      await client.disableCodeScanningDefaultSetup(owner, name);
      return;
    case 'label':
      await client.createLabel(owner, name, step.detail);
      return;
  }
}

export async function runProvision(
  runner: CommandRunner,
  argv: readonly string[],
  print: (line: string) => void,
): Promise<number> {
  const args = parseArgs(argv, {
    values: ['--owner', '--name'],
    flags: ['--dry-run', '--enable-code-scanning-gate'],
  });
  if (!args.ok) {
    print(`ERROR ${args.error}. ${USAGE}`);
    return 1;
  }
  const name = args.values['--name'] ?? DEFAULT_REPOSITORY_NAME;
  const nameError = validateRepositoryName(name);
  if (nameError !== null) {
    print(`ERROR ${nameError}`);
    return 1;
  }
  const dryRun = args.flags.has('--dry-run');
  const client = new GitHubClient(runner);
  const git = new Git(runner);

  try {
    // 1. Prerequisites (exit 2).
    await checkPrerequisites(client, git);
    const localMain = await git.localMainSha();
    if (localMain === null) {
      throw new Stop(
        2,
        'The local branch main is missing or has no commits. Commit the initial project on main first.',
      );
    }

    // 2. Owner (FR-002).
    const login = (await client.currentUser()).login;
    const owner = args.values['--owner'] ?? login;
    const permission = await client.ownerPermission(owner, login);
    if (permission.kind === 'not-found') {
      throw new Stop(
        2,
        `The owner ${owner} is not your account and not an organisation you can see.`,
      );
    }
    if (permission.kind === 'org' && !permission.canCreate) {
      throw new Stop(2, `Your account (${login}) cannot create repositories in ${owner}.`);
    }

    // 3. Origin (FR-003): an origin pointing elsewhere stops before any repository call.
    const originUrl = await git.originUrl();
    const origin: OriginState =
      originUrl === null
        ? 'absent'
        : isIntendedOrigin(originUrl, owner, name)
          ? 'intended'
          : 'other';
    const base = {
      owner,
      name,
      currentBranch: await git.currentBranch(),
      origin,
      ...(originUrl === null ? {} : { originUrl }),
      enableGate: args.flags.has('--enable-code-scanning-gate'),
    };
    if (origin === 'other') {
      const result = planProvisioning({ ...base, remote: null, actionsAppId: 0, labels: [] });
      if (result.kind === 'abort') throw new Stop(result.exitCode, result.reason);
    }

    // 4. Remote state.
    const repository = await client.getRepository(owner, name);
    let remote: PlanInput['remote'] = null;
    if (repository !== null) {
      const relation = await detectRelation(
        git,
        repository.cloneUrl,
        localMain,
        origin === 'intended',
      );
      const unsafe = unsafeRelationReason(relation, `${owner}/${name}`);
      if (unsafe !== null) throw new Stop(3, unsafe);
      remote = { relation, governance: await readGovernance(client, owner, name, repository) };
    }

    // 5. Plan, then apply.
    const result = planProvisioning({
      ...base,
      remote,
      actionsAppId: await client.actionsAppId(),
      labels: repository === null ? [] : await client.listLabels(owner, name),
    });
    if (result.kind === 'abort') throw new Stop(result.exitCode, result.reason);
    if (dryRun) print(`Dry run for ${owner}/${name}: nothing will be changed.`);
    for (const step of result.steps) {
      if (!dryRun && (step.outcome === 'create' || step.outcome === 'update')) {
        try {
          await execute(step, client, git, owner, name);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          print(`${pad('FAIL')} ${step.step}: ${message}`);
          print(
            'Provisioning stopped. Fix the cause and re-run; completed steps are detected and skipped.',
          );
          return 1;
        }
      }
      print(summary(step, dryRun));
    }
    if (!dryRun)
      print(`Done. Run npm run verify:github -- --owner ${owner} --name ${name} to verify.`);
    return 0;
  } catch (error) {
    if (error instanceof Stop) {
      print(`ERROR ${error.message}`);
      return error.exitCode;
    }
    if (error instanceof GitHubApiError || error instanceof GitError) {
      print(`ERROR ${error.message}`);
      return 1;
    }
    throw error;
  }
}

if (isMain(import.meta.url)) {
  process.exitCode = await runProvision(createCommandRunner(), process.argv.slice(2), (line) => {
    console.log(line);
  });
}
