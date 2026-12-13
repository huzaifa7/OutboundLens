import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkIssueForms } from '../../scripts/lib/issue-forms.ts';

/** The feedback forms of spec FR-025 (data-model.md FeedbackForm). */

const root = path.resolve(import.meta.dirname, '../..');
const forms = '.github/ISSUE_TEMPLATE';

/** The repository's forms with one file changed. */
function broken(file: string, change: (text: string) => string): string[] {
  const copy = mkdtempSync(path.join(tmpdir(), 'forms-'));
  try {
    cpSync(path.join(root, forms), path.join(copy, forms), { recursive: true });
    const target = path.join(copy, forms, file);
    const before = readFileSync(target, 'utf8');
    const after = change(before);
    expect(after, `the change to ${file} did nothing`).not.toBe(before);
    writeFileSync(target, after);
    return checkIssueForms(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

describe('the issue forms', () => {
  it('the repository has all four forms and the configuration', () => {
    expect(checkIssueForms(root)).toEqual([]);
  });

  it.each([
    [
      'blank issues allowed',
      'config.yml',
      (t: string) => t.replace('blank_issues_enabled: false', 'blank_issues_enabled: true'),
      /blank/,
    ],
    [
      'no private security route',
      'config.yml',
      (t: string) => t.replace('security/advisories/new', 'issues/new'),
      /private vulnerability reporting/,
    ],
    [
      'no kind in the title',
      'defect.yml',
      (t: string) => t.replace(/^title:.*$/m, "title: ''"),
      /title/,
    ],
    [
      'no label of its kind',
      'request.yml',
      (t: string) => t.replace('labels: [request]', 'labels: [other]'),
      /label/,
    ],
    [
      'no warning about secrets',
      'limitation.yml',
      (t: string) => t.replaceAll(/secrets/gi, 'things'),
      /secrets/,
    ],
    [
      'an input that is not required',
      'defect.yml',
      (t: string) => t.replace('required: true', 'required: false'),
      /product-version/,
    ],
    [
      'a question without the question',
      'question.yml',
      (t: string) => t.replace('id: question', 'id: other'),
      /question/,
    ],
  ])('refuses %s', (_what, file, change, message) => {
    expect(broken(file, change).join('\n')).toMatch(message);
  });
});
