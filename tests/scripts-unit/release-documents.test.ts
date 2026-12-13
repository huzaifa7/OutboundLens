import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkChangelog,
  checkChecklist,
  checkKnownIssues,
  checkNextRelease,
  checkRegister,
  CHECKLIST_TOPICS,
  parseChecklist,
  parseKnownIssues,
  parseRegister,
} from '../../scripts/lib/release-documents.ts';

/** The shapes of contracts/release-documents.md (spec FR-023, FR-024). */

let root: string;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'release-docs-'));
  for (const file of [
    'docs/release/evidence.md',
    'docs/proof.md',
    'specs/010-x/evidence/hardening-report.md',
    'specs/011-packaging-initial-release/evidence/.keep',
  ]) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), '# proof\n');
  }
  writeFileSync(
    path.join(root, 'specs/010-x/evidence/hardening-report.md'),
    '## 10. Not checked\n\n| Gap | Reason |\n| --- | --- |\n| macOS | Outside |\n\n## 11. Other\n',
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const table = (header: string, rows: string[]): string =>
  `${header}\n${header.replace(/[^|]+/g, ' --- ')}\n${rows.join('\n')}\n`;

describe('the release checklist', () => {
  const header = '| ID | Condition | State | Evidence | Reason | Owner |';
  const rows = CHECKLIST_TOPICS.map(([topic], index) => {
    const id = `RC-${String(index + 1).padStart(3, '0')}`;
    return `| ${id} | ${topic} | done | [proof](evidence.md) | | |`;
  });
  const checklist = (changed: string[] = rows, version = 'Version: 0.1.0'): string =>
    `# Release checklist\n\n${version}\n\n${table(header, changed)}`;
  const replaced = (index: number, row: string): string =>
    checklist(rows.map((old, i) => (i === index ? row : old)));

  it('has the eighteen minimum conditions of the contract', () => {
    expect(CHECKLIST_TOPICS).toHaveLength(18);
  });

  it('accepts a complete checklist', () => {
    expect(checkChecklist(root, checklist())).toEqual([]);
    expect(parseChecklist(checklist())[0]).toMatchObject({ id: 'RC-001', state: 'done' });
  });

  const first = CHECKLIST_TOPICS[0]?.[0] ?? '';

  it.each([
    ['a done row without evidence', `| RC-001 | ${first} | done | | | |`, /RC-001.*evidence/],
    [
      'evidence that does not exist',
      `| RC-001 | ${first} | done | [x](gone.md) | | |`,
      /RC-001.*gone\.md/,
    ],
    ['an open row without a reason', `| RC-001 | ${first} | open | | | maintainer |`, /reason/],
    ['an open row without an owner', `| RC-001 | ${first} | open | | Not run | |`, /owner/],
    ['another state', `| RC-001 | ${first} | maybe | | | |`, /state/],
    ['two sentences', `| RC-001 | ${first}. And more | open | | x | y |`, /one sentence/],
    ['ids out of order', `| RC-002 | ${first} | open | | x | y |`, /RC-001/],
  ])('refuses %s', (_what, row, message) => {
    expect(checkChecklist(root, replaced(0, row)).join('\n')).toMatch(message);
  });

  it('accepts a named workflow run as evidence', () => {
    const run = 'https://github.com/huzaifa7/OutboundLens/actions/runs/123';
    const row = `| RC-001 | ${first} | done | [run](${run}) | | |`;
    expect(checkChecklist(root, replaced(0, row))).toEqual([]);
  });

  it('refuses a missing condition and a missing version line', () => {
    expect(checkChecklist(root, checklist(rows.slice(0, -1))).join()).toMatch(/publishing steps/i);
    expect(checkChecklist(root, checklist(rows, '')).join()).toMatch(/Version/);
  });
});

describe('the known-issues list', () => {
  const header = '| ID | Area | What is true | What you will notice | Source | Status |';
  const good =
    '| KI-001 | platform | macOS is not verified. | It may not start. | [report](proof.md) | open |';
  const limits =
    'It does not run in Restricted Mode, in virtual workspaces or in VS Code for the Web. ' +
    'A check cannot find an item nobody recorded.';
  const list = (rows: string[], extra = limits): string =>
    `# Known issues\n\nVersion: 0.1.0\n\n${extra}\n\n${table(header, rows)}`;

  it('accepts a good list, and an accepted row with a name and a date', () => {
    const accepted = good
      .replace('KI-001', 'KI-002')
      .replace('| open |', '| accepted by Sam Doe, 2026-12-13 |');
    expect(checkKnownIssues(root, list([good, accepted]))).toEqual([]);
    expect(parseKnownIssues(list([good]))[0]).toMatchObject({ id: 'KI-001', area: 'platform' });
  });

  it.each([
    ['another area', good.replace('platform', 'other'), /area/],
    ['no statement', good.replace('macOS is not verified.', ''), /What is true/],
    ['blame wording', good.replace('is not verified', 'we did not get to'), /users/],
    ['no effect', good.replace('It may not start.', ''), /notice/],
    ['two effects', good.replace('It may not start.', 'It fails. It stops.'), /one sentence/],
    ['a source that does not exist', good.replace('proof.md', 'gone.md'), /gone\.md/],
    ['no source', good.replace('[report](proof.md)', 'the report'), /Source/],
    ['accepted without a name', good.replace('| open |', '| accepted |'), /by <name>, <date>/],
  ])('refuses %s', (_what, row, message) => {
    expect(checkKnownIssues(root, list([row])).join('\n')).toMatch(message);
  });

  it('refuses a repeated id', () => {
    expect(checkKnownIssues(root, list([good, good])).join()).toMatch(/KI-001.*twice/);
  });

  it('must say where the product cannot run and what a check cannot find', () => {
    const problems = checkKnownIssues(root, list([good], '')).join('\n');
    expect(problems).toMatch(/Restricted Mode/);
    expect(problems).toMatch(/virtual workspaces/);
    expect(problems).toMatch(/for the Web/);
    expect(problems).toMatch(/nobody recorded/);
  });
});

describe('the open-items register', () => {
  const known =
    '# Known issues\n\n| ID | Area | What is true | What you will notice | Source | Status |\n' +
    '| --- | --- | --- | --- | --- | --- |\n| KI-001 | platform | a | b | c | open |\n';
  const source = '[report](../../010-x/evidence/hardening-report.md)';
  const line = `- F9 not-verified: macOS — ${source} → KI-001`;
  const register = (
    items = [line],
    files = ['- `specs/010-x/evidence/hardening-report.md`'],
    signed = 'Signed complete: Sam Doe, 2026-12-13',
  ): string =>
    `# Open items\n\nA check cannot find an item nobody recorded.\n\n## Files read\n\n${files.join('\n')}\n\n` +
    `## Open items\n\n${items.join('\n')}\n\n${signed}\n`;

  it('accepts a signed register whose lines are all carried', () => {
    expect(checkRegister(root, register(), known)).toEqual([]);
    expect(parseRegister(register()).items[0]).toMatchObject({
      feature: 'F9',
      kind: 'not-verified',
      text: 'macOS',
      issue: 'KI-001',
    });
  });

  it.each([
    ['no known issue', register([line.replace(' → KI-001', '')]), /cannot read/],
    ['an unknown known issue', register([line.replace('KI-001', 'KI-009')]), /KI-009/],
    ['another kind', register([line.replace('not-verified', 'idea')]), /cannot read/],
    ['a source that does not exist', register([line.replace('hardening', 'gone')]), /gone/],
    ['a listed file that is missing', register([line], ['- `specs/gone.md`']), /specs\/gone\.md/],
    ['no listed files', register([line], []), /files read/],
    ['no signature', register([line], undefined, 'Signed complete: <name>, <date>'), /signed/],
    ['no sign-off line', register([line], undefined, ''), /signed/],
    [
      'a "not checked" row that no line quotes',
      register([line.replace('macOS', 'Linux')]),
      /macOS/,
    ],
  ])('refuses %s', (_what, text, message) => {
    expect(checkRegister(root, text, known).join('\n')).toMatch(message);
  });

  it('must state that a check cannot find an unrecorded item', () => {
    const text = register().replace('A check cannot find an item nobody recorded.', '');
    expect(checkRegister(root, text, known).join()).toMatch(/nobody recorded/);
  });
});

describe('the next-release list and the changelog', () => {
  const header = '| Kind | Statement | Raised against | Link |';

  it('accepts limitations and requests with a version and a link that exists', () => {
    const text = table(header, [
      '| limitation | No macOS. | 0.1.0 | [KI-001](proof.md) |',
      '| request | Export. | 0.1.0 | [issue](https://github.com/huzaifa7/OutboundLens/issues/1) |',
    ]);
    expect(checkNextRelease(root, text)).toEqual([]);
  });

  it.each([
    ['another kind', '| defect | x | 0.1.0 | [a](proof.md) |', /limitation or request/],
    ['no statement', '| request | | 0.1.0 | [a](proof.md) |', /statement/],
    ['no version', '| request | x | soon | [a](proof.md) |', /version/],
    ['a dead link', '| request | x | 0.1.0 | [a](gone.md) |', /gone\.md/],
  ])('refuses %s', (_what, row, message) => {
    expect(checkNextRelease(root, table(header, [row])).join()).toMatch(message);
  });

  const changelog = (date: string, body = 'An early release.'): string =>
    `# Changelog\n\n## [0.1.0] - ${date}\n\n${body}\n`;

  it('accepts a dated first entry that says it is an early release', () => {
    expect(checkChangelog(changelog('2026-12-13'), '2026-12-13')).toEqual([]);
  });

  it.each([
    ['a date in the future', changelog('2027-01-01'), /future/],
    ['no date', changelog('soon'), /date/],
    ['no word of an early release', changelog('2026-12-13', 'Done.'), /early release/],
  ])('refuses %s', (_what, text, message) => {
    expect(checkChangelog(text, '2026-12-13').join()).toMatch(message);
  });
});

describe("the repository's own records", () => {
  const repo = path.resolve(import.meta.dirname, '../..');
  const read = (file: string): string => readFileSync(path.join(repo, file), 'utf8');

  it('are consistent; only the maintainer signature may still be missing', () => {
    const known = read('docs/known-issues.md');
    const register = read('specs/011-packaging-initial-release/evidence/open-items.md');
    expect([
      ...checkChecklist(repo, read('docs/release/release-checklist.md')),
      ...checkKnownIssues(repo, known),
      ...checkRegister(repo, register, known).filter((p) => !/not yet signed/.test(p)),
      ...checkNextRelease(repo, read('docs/next-release.md')),
    ]).toEqual([]);
  });

  it('give every known issue of the register a row, and every row an id in order', () => {
    const ids = parseKnownIssues(read('docs/known-issues.md')).map((issue) => issue.id);
    expect(ids).toEqual(ids.map((_, i) => `KI-${String(i + 1).padStart(3, '0')}`));
  });
});
