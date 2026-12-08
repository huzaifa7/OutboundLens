import type { CommandResult, CommandRunner } from './command-runner.ts';

export class GitError extends Error {
  override readonly name = 'GitError';
}

function describeFailure(result: CommandResult): string {
  if (result.kind === 'not-found') return 'git is not installed';
  const detail = (result.stderr || result.stdout).trim();
  return detail === '' ? `exit code ${String(result.exitCode)}` : detail;
}

/** Thin, typed wrapper over the `git` commands the provisioning scripts need. */
export class Git {
  private readonly runner: CommandRunner;
  private readonly cwd: string | undefined;

  constructor(runner: CommandRunner, cwd?: string) {
    this.runner = runner;
    this.cwd = cwd;
  }

  private run(args: readonly string[]): Promise<CommandResult> {
    return this.runner.run('git', args, this.cwd === undefined ? {} : { cwd: this.cwd });
  }

  private async runOrThrow(args: readonly string[], what: string): Promise<string> {
    const result = await this.run(args);
    if (result.kind !== 'completed' || result.exitCode !== 0) {
      throw new GitError(`${what} failed: ${describeFailure(result)}`);
    }
    return result.stdout;
  }

  /** The installed git version, or null when git is not installed. */
  async version(): Promise<string | null> {
    const result = await this.run(['--version']);
    if (result.kind !== 'completed' || result.exitCode !== 0) return null;
    return /(\d+\.\d+(?:\.\d+)?)/.exec(result.stdout)?.[1] ?? null;
  }

  async currentBranch(): Promise<string | null> {
    const result = await this.run(['rev-parse', '--abbrev-ref', 'HEAD']);
    if (result.kind !== 'completed' || result.exitCode !== 0) return null;
    return result.stdout.trim();
  }

  /** The commit at the tip of local `main`, or null when `main` has no commits. */
  async localMainSha(): Promise<string | null> {
    const result = await this.run(['rev-parse', '--verify', '--quiet', 'refs/heads/main^{commit}']);
    if (result.kind !== 'completed' || result.exitCode !== 0) return null;
    return result.stdout.trim() || null;
  }

  async originUrl(): Promise<string | null> {
    const result = await this.run(['remote', 'get-url', 'origin']);
    if (result.kind !== 'completed' || result.exitCode !== 0) return null;
    return result.stdout.trim() || null;
  }

  async commitExists(sha: string): Promise<boolean> {
    const result = await this.run(['cat-file', '-e', `${sha}^{commit}`]);
    return result.kind === 'completed' && result.exitCode === 0;
  }

  /** True when `ancestor` is an ancestor of, or equal to, `descendant`. */
  async isAncestor(ancestor: string, descendant: string): Promise<boolean> {
    const result = await this.run(['merge-base', '--is-ancestor', ancestor, descendant]);
    if (result.kind === 'completed' && result.exitCode === 0) return true;
    if (result.kind === 'completed' && result.exitCode === 1) return false;
    throw new GitError(`Ancestry check failed: ${describeFailure(result)}`);
  }

  /** The SHA of `main` on a remote URL, or null when the remote has no `main` branch. */
  async remoteMainSha(url: string): Promise<string | null> {
    const stdout = await this.runOrThrow(
      ['ls-remote', url, 'refs/heads/main'],
      'Reading remote main',
    );
    const line = stdout.split(/\r?\n/).find((l) => l.endsWith('\trefs/heads/main'));
    return line?.split('\t')[0] ?? null;
  }

  /** Fetches `origin/main` into `refs/remotes/origin/main`. Never changes a local branch. */
  async fetchRemoteMain(): Promise<void> {
    await this.runOrThrow(
      ['fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'],
      'Fetching origin main',
    );
  }

  async remoteTrackingMainSha(): Promise<string | null> {
    const result = await this.run([
      'rev-parse',
      '--verify',
      '--quiet',
      'refs/remotes/origin/main^{commit}',
    ]);
    if (result.kind !== 'completed' || result.exitCode !== 0) return null;
    return result.stdout.trim() || null;
  }

  async addOrigin(url: string): Promise<void> {
    await this.runOrThrow(['remote', 'add', 'origin', url], 'Adding origin');
  }

  async pushMain(): Promise<void> {
    await this.runOrThrow(
      ['push', '--set-upstream', 'origin', 'refs/heads/main:refs/heads/main'],
      'Pushing main',
    );
  }
}
