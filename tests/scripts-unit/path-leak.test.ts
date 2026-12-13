import { describe, expect, it } from 'vitest';
import { findPathLeaks, leakContext } from '../../scripts/lib/path-leak.ts';

/** What counts as a machine path in a packaged file (Feature 10, spec FR-003). */

const context = { userNames: ['jsmith'], folders: ['D:\\work\\OutboundLens'] };
const found = (text: string, encoding: BufferEncoding = 'utf8'): string[] =>
  findPathLeaks(Buffer.from(text, encoding), context);

describe('findPathLeaks', () => {
  it.each([
    ['a drive-letter path', 'C:\\agent\\obj\\Release'],
    ['the same, escaped in JSON', '{"p":"C:\\\\agent\\\\obj"}'],
    ['a Linux home folder', 'at /home/someone/src/a.cs'],
    ['a macOS home folder', 'at /Users/someone/src/a.cs'],
    ["the build user's name", 'built by JSmith here'],
    ['the checkout folder', 'D:\\work\\OutboundLens\\src'],
    ['the checkout folder with forward slashes', 'D:/work/OutboundLens/src'],
  ])('finds %s', (_, text) => {
    expect(found(text)).not.toEqual([]);
  });

  it('finds a path stored as UTF-16, as .NET assemblies store strings, at either alignment', () => {
    expect(found('C:\\agent\\obj', 'utf16le')).not.toEqual([]);
    const shifted = Buffer.concat([Buffer.from([0]), Buffer.from('C:\\agent\\obj', 'utf16le')]);
    expect(findPathLeaks(shifted, context)).not.toEqual([]);
  });

  it.each([
    'Refers to:\\nShop',
    'https://example.invalid/a',
    '/_/src/analyzer/obj/Release/a.pdb',
    'a ratio of 3:\\2',
  ])('leaves harmless text alone: %s', (text) => {
    expect(found(text)).toEqual([]);
  });
});

describe('the names of this machine', () => {
  it('takes the user and the checkout folder', () => {
    expect(leakContext('jsmith', '/srv/build/repo')).toEqual({
      userNames: ['jsmith'],
      folders: ['/srv/build/repo'],
    });
  });

  // The account that builds may be part of a longer public name, such as a repository owner's.
  it('matches the name as a whole word, not inside a longer one', () => {
    expect(found('https://github.com/jsmith7/repo')).toEqual([]);
    expect(found('ajsmith wrote this')).toEqual([]);
    expect(found('owner: jsmith_')).not.toEqual([]);
  });

  // A name every build machine shares identifies nobody, and is an ordinary English word: it counts
  // only where it is a folder of a path.
  it('matches a generic account name only as part of a path', () => {
    const generic = leakContext('runner', '/srv/repo');
    expect(findPathLeaks(Buffer.from('the test runner stopped'), generic)).toEqual([]);
    expect(findPathLeaks(Buffer.from('work\\runner\\x'), generic)).not.toEqual([]);
  });
});
