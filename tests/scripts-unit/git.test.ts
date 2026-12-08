import { describe, expect, it } from 'vitest';
import { Git, GitError } from '../../scripts/lib/git.ts';
import { fail, FakeRunner, notFound, ok } from './fakes/fake-runner.ts';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

describe('git helpers', () => {
  it('reports whether git is installed', async () => {
    expect(
      await new Git(new FakeRunner().on('git', ['--version'], ok('git version 2.47.1'))).version(),
    ).toBe('2.47.1');
    expect(
      await new Git(new FakeRunner().on('git', ['--version'], notFound('git'))).version(),
    ).toBeNull();
  });

  it('reads the current branch', async () => {
    const runner = new FakeRunner().on('git', ['rev-parse', '--abbrev-ref', 'HEAD'], ok('main\n'));
    expect(await new Git(runner).currentBranch()).toBe('main');
  });

  it('returns null for the current branch outside a repository', async () => {
    const runner = new FakeRunner().on(
      'git',
      ['rev-parse'],
      fail(128, 'fatal: not a git repository'),
    );
    expect(await new Git(runner).currentBranch()).toBeNull();
  });

  it('reads the local main head, or null when main has no commits', async () => {
    const withCommits = new FakeRunner().on(
      'git',
      ['rev-parse', '--verify', '--quiet'],
      ok(`${SHA_A}\n`),
    );
    expect(await new Git(withCommits).localMainSha()).toBe(SHA_A);
    expect(withCommits.calls[0]?.args).toEqual([
      'rev-parse',
      '--verify',
      '--quiet',
      'refs/heads/main^{commit}',
    ]);

    const empty = new FakeRunner().on('git', ['rev-parse', '--verify', '--quiet'], fail(1));
    expect(await new Git(empty).localMainSha()).toBeNull();
  });

  it('reads the origin URL, or null when there is no origin', async () => {
    const present = new FakeRunner().on(
      'git',
      ['remote', 'get-url', 'origin'],
      ok('https://github.com/octo/OutboundLens.git\n'),
    );
    expect(await new Git(present).originUrl()).toBe('https://github.com/octo/OutboundLens.git');

    const absent = new FakeRunner().on(
      'git',
      ['remote', 'get-url', 'origin'],
      fail(2, 'error: No such remote'),
    );
    expect(await new Git(absent).originUrl()).toBeNull();
  });

  it('checks whether a commit exists locally', async () => {
    const runner = new FakeRunner()
      .on('git', ['cat-file', '-e', `${SHA_A}^{commit}`], ok())
      .on('git', ['cat-file', '-e', `${SHA_B}^{commit}`], fail(1));
    const git = new Git(runner);
    expect(await git.commitExists(SHA_A)).toBe(true);
    expect(await git.commitExists(SHA_B)).toBe(false);
  });

  it('checks ancestry with merge-base --is-ancestor', async () => {
    const runner = new FakeRunner()
      .on('git', ['merge-base', '--is-ancestor', SHA_A, SHA_B], ok())
      .on('git', ['merge-base', '--is-ancestor', SHA_B, SHA_A], fail(1));
    const git = new Git(runner);
    expect(await git.isAncestor(SHA_A, SHA_B)).toBe(true);
    expect(await git.isAncestor(SHA_B, SHA_A)).toBe(false);
  });

  it('throws when the ancestry check itself fails', async () => {
    const runner = new FakeRunner().on('git', ['merge-base'], fail(128, 'fatal: bad object'));
    await expect(new Git(runner).isAncestor(SHA_A, SHA_B)).rejects.toBeInstanceOf(GitError);
  });

  it('reads the remote main SHA with ls-remote, or null when main is empty', async () => {
    const url = 'https://github.com/octo/OutboundLens.git';
    const withMain = new FakeRunner().on(
      'git',
      ['ls-remote', url],
      ok(`${SHA_B}\trefs/heads/main\n`),
    );
    expect(await new Git(withMain).remoteMainSha(url)).toBe(SHA_B);
    expect(withMain.calls[0]?.args).toEqual(['ls-remote', url, 'refs/heads/main']);

    const empty = new FakeRunner().on('git', ['ls-remote', url], ok(''));
    expect(await new Git(empty).remoteMainSha(url)).toBeNull();

    const broken = new FakeRunner().on(
      'git',
      ['ls-remote', url],
      fail(128, 'fatal: could not read'),
    );
    await expect(new Git(broken).remoteMainSha(url)).rejects.toBeInstanceOf(GitError);
  });

  it('fetches origin main into refs/remotes/origin/main without touching local branches', async () => {
    const runner = new FakeRunner().on('git', ['fetch'], ok());
    await new Git(runner).fetchRemoteMain();
    expect(runner.calls[0]?.args).toEqual([
      'fetch',
      '--no-tags',
      'origin',
      '+refs/heads/main:refs/remotes/origin/main',
    ]);
    // The refspec writes only the remote-tracking ref.
    expect(runner.calls[0]?.args.some((a) => a.includes(':refs/heads/'))).toBe(false);
  });

  it('reports a failed fetch as a GitError naming the cause', async () => {
    const runner = new FakeRunner().on('git', ['fetch'], fail(128, 'fatal: Authentication failed'));
    await expect(new Git(runner).fetchRemoteMain()).rejects.toThrow(/Authentication failed/);
  });

  it('adds origin and pushes main', async () => {
    const runner = new FakeRunner().on('git', ['remote', 'add'], ok()).on('git', ['push'], ok());
    const git = new Git(runner);
    await git.addOrigin('https://github.com/octo/OutboundLens.git');
    await git.pushMain();
    expect(runner.calls.map((c) => c.args)).toEqual([
      ['remote', 'add', 'origin', 'https://github.com/octo/OutboundLens.git'],
      ['push', '--set-upstream', 'origin', 'refs/heads/main:refs/heads/main'],
    ]);
  });
});
