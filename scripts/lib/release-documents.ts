/**
 * The shapes of the files the release is judged by (Feature 10, contracts/release-documents.md),
 * read so that `npm run release:check` can compare them with each other and with the repository.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const CHECKLIST_FILE = 'docs/release/release-checklist.md';
export const KNOWN_ISSUES_FILE = 'docs/known-issues.md';
export const NEXT_RELEASE_FILE = 'docs/next-release.md';
export const REGISTER_FILE = 'specs/011-packaging-initial-release/evidence/open-items.md';

/** The conditions a checklist has at least (spec FR-023), each with the words that name it. */
export const CHECKLIST_TOPICS: [string, RegExp][] = [
  ['Package contents are only what is allowed', /package contents/i],
  ['Reproducibility of the package is shown', /reproducib|byte-identical/i],
  ['Clean install works on every supported combination', /clean install works/i],
  ['Core workflows work in the clean install', /core workflows/i],
  ['Missing runtime message is shown', /missing runtime/i],
  ['Documentation checks pass', /documentation checks/i],
  ['Network and data-flow inspection shows nothing leaves', /network and data-flow/i],
  ['Diagnostic output is free of secrets', /diagnostic output/i],
  [
    'Security and dependency checks have no critical or high finding open',
    /security and dependency/i,
  ],
  ['Third-party list is complete', /third-party list/i],
  ['Version consistency holds everywhere', /version consistency/i],
  ['Known issues are reviewed', /known issues (are |is )?reviewed/i],
  ['Sample and pictures are current', /sample and pictures/i],
  ['Issue forms are present', /issue forms/i],
  ['Private vulnerability reporting is switched on', /private vulnerability reporting/i],
  ['Repository public so the pictures load', /repository (is )?public/i],
  ['Publisher exists and is the maintainer’s', /publisher/i],
  ['Publishing steps are written', /publishing steps/i],
];

const AREAS = [
  'analysis',
  'graph',
  'panel',
  'accessibility',
  'packaging',
  'platform',
  'documentation',
  'release',
];
const KINDS = ['finding', 'exception', 'not-verified', 'not-done'];
const RUN_OUTPUT = /^https:\/\/github\.com\/[\w-]+\/OutboundLens\/actions\/runs\/\d+/;
const ISSUE_LINK = /^https:\/\/github\.com\/[\w-]+\/OutboundLens\/issues\/\d+/;
const BLAME =
  /did ?n[o']t get (a)?round|did not get to|\bwe (did not|didn't|failed|forgot|ran out)|\bforgot\b|nobody bothered|not (yet )?got (a)?round/i;
const UNRECORDED = /cannot find an item nobody recorded/i;

/** The rows of the first table whose header starts with these two columns. */
function tableRows(markdown: string, first: string, second: string): string[][] {
  const lines = markdown.split(/\r?\n/);
  const cells = (line: string): string[] =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim().replaceAll('\\|', '|'));
  const start = lines.findIndex((line) => {
    const [a, b] = cells(line);
    return line.startsWith('|') && a === first && b === second;
  });
  if (start < 0) return [];
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(cells(line));
  }
  return rows;
}

const linkTargets = (text: string): string[] =>
  [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?\s*\)/g)].map((m) => m[1] ?? '');

/** What is wrong with the links of one cell of a document: a target that leads nowhere. */
function deadLinks(root: string, document: string, text: string, allowed: RegExp[] = []): string[] {
  return linkTargets(text)
    .filter((target) => !allowed.some((pattern) => pattern.test(target)))
    .filter((target) => {
      const file = target.split('#')[0] ?? '';
      return (
        /^[a-z][a-z0-9+.-]*:/i.test(target) ||
        file === '' ||
        !existsSync(path.resolve(root, path.dirname(document), decodeURIComponent(file)))
      );
    })
    .map((target) => target);
}

const oneSentence = (text: string): boolean => !/[.!?]\s+["“(]?\p{Lu}/u.test(text);
const id = (prefix: string, index: number): string =>
  `${prefix}-${String(index + 1).padStart(3, '0')}`;
const versionLine = (document: string, text: string): string[] =>
  /^Version:\s*\d+\.\d+\.\d+\s*$/m.test(text) ? [] : [`${document} has no line "Version: x.y.z"`];

export interface ChecklistItem {
  id: string;
  condition: string;
  state: string;
  evidence: string;
  reason: string;
  owner: string;
}

export function parseChecklist(text: string): ChecklistItem[] {
  return tableRows(text, 'ID', 'Condition').map(
    ([itemId = '', condition = '', state = '', evidence = '', reason = '', owner = '']) => ({
      id: itemId,
      condition,
      state,
      evidence,
      reason,
      owner,
    }),
  );
}

export function checkChecklist(root: string, text: string): string[] {
  const items = parseChecklist(text);
  const problems = versionLine(CHECKLIST_FILE, text);
  const say = (item: ChecklistItem, what: string): void => {
    problems.push(`${CHECKLIST_FILE} ${item.id}: ${what}`);
  };
  items.forEach((item, index) => {
    if (item.id !== id('RC', index)) say(item, `ids must be in order; expected ${id('RC', index)}`);
    if (item.condition === '' || !oneSentence(item.condition))
      say(item, 'the condition must be one sentence');
    if (item.state === 'done') {
      if (linkTargets(item.evidence).length === 0) say(item, 'done without a link to evidence');
      for (const target of deadLinks(root, CHECKLIST_FILE, item.evidence, [RUN_OUTPUT]))
        say(item, `the evidence ${target} does not exist`);
    } else if (item.state === 'open') {
      if (item.reason === '') say(item, 'open without a reason');
      if (item.owner === '') say(item, 'open without an owner');
    } else {
      say(item, `the state is "${item.state}", not done or open`);
    }
  });
  for (const [topic, pattern] of CHECKLIST_TOPICS)
    if (!items.some((item) => pattern.test(item.condition)))
      problems.push(`${CHECKLIST_FILE} has no row for: ${topic}`);
  return problems;
}

export interface KnownIssue {
  id: string;
  area: string;
  statement: string;
  effect: string;
  source: string;
  status: string;
  next?: string;
}

export function parseKnownIssues(text: string): KnownIssue[] {
  return tableRows(text, 'ID', 'Area').map(
    ([issueId = '', area = '', statement = '', effect = '', source = '', status = '', next]) => ({
      id: issueId,
      area,
      statement,
      effect,
      source,
      status,
      ...(next !== undefined && next !== '' && { next }),
    }),
  );
}

export function checkKnownIssues(root: string, text: string): string[] {
  const problems = versionLine(KNOWN_ISSUES_FILE, text);
  const seen = new Set<string>();
  for (const issue of parseKnownIssues(text)) {
    const say = (what: string): void => {
      problems.push(`${KNOWN_ISSUES_FILE} ${issue.id}: ${what}`);
    };
    if (!/^KI-\d{3}$/.test(issue.id)) say('the id is not KI-nnn');
    if (seen.has(issue.id)) say('the id is used twice');
    seen.add(issue.id);
    if (!AREAS.includes(issue.area))
      say(`the area "${issue.area}" is not one of ${AREAS.join(', ')}`);
    if (issue.statement === '') say('"What is true" is empty');
    if (BLAME.test(`${issue.statement} ${issue.effect}`))
      say('say what the product does, in words for users');
    if (issue.effect === '') say('"What you will notice" is empty');
    else if (!oneSentence(issue.effect)) say('"What you will notice" must be one sentence');
    if (linkTargets(issue.source).length === 0) say('the Source has no link');
    for (const target of deadLinks(root, KNOWN_ISSUES_FILE, issue.source))
      say(`the source ${target} does not exist`);
    if (!/^(open|fixed|accepted\b.*\bby [^,]+, \d{4}-\d{2}-\d{2})$/.test(issue.status))
      say('the status is open, fixed, or accepted ending "by <name>, <date>"');
  }
  const required: [string, RegExp][] = [
    ['Restricted Mode', /Restricted Mode/],
    ['virtual workspaces', /virtual workspaces/i],
    ['VS Code for the Web', /for the Web/],
    ['that a check cannot find an item nobody recorded', UNRECORDED],
  ];
  for (const [what, pattern] of required)
    if (!pattern.test(text)) problems.push(`${KNOWN_ISSUES_FILE} does not say: ${what}`);
  return problems;
}

export interface OpenItem {
  feature: string;
  kind: string;
  text: string;
  source: string;
  issue: string;
}

export interface Register {
  /** Every evidence file that was read, as a path from the repository root. */
  files: string[];
  items: OpenItem[];
  unreadable: string[];
  signed?: { name: string; date: string };
}

/** The list entries under one `## ` heading, a wrapped entry read as one line. */
function entries(text: string, heading: string): string[] {
  const section = new RegExp(
    `^## ${heading}\\s*$([\\s\\S]*?)(?=^## |^Signed complete:|(?![\\s\\S]))`,
    'm',
  );
  return (section.exec(text)?.[1] ?? '')
    .split(/\r?\n/)
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim());
}

export function parseRegister(text: string): Register {
  const items: OpenItem[] = [];
  const unreadable: string[] = [];
  const shape = new RegExp(
    `^(F\\d) (${KINDS.join('|')}): (.+?) — (\\[[^\\]]*\\]\\([^)\\s]+\\)) → (KI-\\d{3})$`,
  );
  for (const line of entries(text, 'Open items')) {
    const found = shape.exec(line);
    if (!found) unreadable.push(line);
    else {
      const [, feature = '', kind = '', quoted = '', source = '', issue = ''] = found;
      items.push({ feature, kind, text: quoted, source, issue });
    }
  }
  const files = entries(text, 'Files read').map((line) => line.replace(/^`|`.*$/g, ''));
  const [, name, date] =
    /^Signed complete:[ \t]*([^<,\r\n][^,\r\n]*),[ \t]*(\d{4}-\d{2}-\d{2})[ \t]*$/m.exec(text) ??
    [];
  return {
    files,
    items,
    unreadable,
    ...(name !== undefined && date !== undefined && { signed: { name: name.trim(), date } }),
  };
}

/** The first column of the "Not checked" table of an evidence report, or nothing. */
const notChecked = (report: string): string[] =>
  tableRows(report.slice(Math.max(0, report.search(/^## .*Not checked/m))), 'Gap', 'Reason').map(
    ([gap = '']) => gap,
  );

export function checkRegister(
  root: string,
  text: string,
  knownIssues: string,
  readFile: (file: string) => string = (file) => readFileSync(file, 'utf8'),
): string[] {
  const register = parseRegister(text);
  const problems: string[] = [];
  const say = (what: string): void => {
    problems.push(`${REGISTER_FILE}: ${what}`);
  };
  const known = new Set(parseKnownIssues(knownIssues).map((issue) => issue.id));
  if (register.files.length === 0) say('the list of files read is empty');
  for (const file of register.files)
    if (!existsSync(path.join(root, file))) say(`the listed evidence file ${file} does not exist`);
  for (const line of register.unreadable) say(`cannot read the line "${line}"`);
  for (const item of register.items) {
    if (!known.has(item.issue))
      say(`${item.issue} is not in ${KNOWN_ISSUES_FILE} ("${item.text}")`);
    for (const target of deadLinks(root, REGISTER_FILE, item.source))
      say(`the source ${target} does not exist`);
  }
  // Every row of a "Not checked" table among the files read is quoted in a line.
  for (const file of register.files) {
    const full = path.join(root, file);
    if (!file.endsWith('hardening-report.md') || !existsSync(full)) continue;
    for (const gap of notChecked(readFile(full)))
      if (!register.items.some((item) => item.text.toLowerCase().includes(gap.toLowerCase())))
        say(`no line quotes the "Not checked" row "${gap}" of ${file}`);
  }
  if (!UNRECORDED.test(text))
    say('it does not say that a check cannot find an item nobody recorded');
  if (register.signed === undefined)
    say('not yet signed: the maintainer writes "Signed complete: <name>, <date>"');
  return problems;
}

export function checkNextRelease(root: string, text: string): string[] {
  const problems: string[] = [];
  const rows = tableRows(text, 'Kind', 'Statement');
  if (rows.length === 0) problems.push(`${NEXT_RELEASE_FILE} has no entries`);
  for (const [kind = '', statement = '', raised = '', link = ''] of rows) {
    const say = (what: string): void => {
      problems.push(`${NEXT_RELEASE_FILE} "${statement || link}": ${what}`);
    };
    if (kind !== 'limitation' && kind !== 'request') say('the kind is limitation or request');
    if (statement === '') say('no statement');
    if (!/^\d+\.\d+\.\d+$/.test(raised)) say('"Raised against" is not a version');
    if (linkTargets(link).length === 0) say('no link');
    for (const target of deadLinks(root, NEXT_RELEASE_FILE, link, [ISSUE_LINK]))
      say(`the link ${target} does not exist`);
  }
  return problems;
}

/** The first entry of the changelog is dated, not in the future, and calls the release early. */
export function checkChangelog(text: string, today: string): string[] {
  const entry = /^## \[[^\]]+\](.*)$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  const date = /^ - (\d{4}-\d{2}-\d{2})\s*$/.exec(entry?.[1] ?? '')?.[1];
  const problems: string[] = [];
  if (date === undefined) problems.push('CHANGELOG.md: the first entry has no date');
  else if (date > today) problems.push(`CHANGELOG.md: the date ${date} is in the future`);
  if (!/early release/i.test(entry?.[2] ?? ''))
    problems.push('CHANGELOG.md: the first entry does not say it is an early release');
  return problems;
}
