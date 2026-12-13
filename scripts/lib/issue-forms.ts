/**
 * The feedback forms are present and ask what they must (Feature 10, spec FR-025).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { FEEDBACK_KINDS } from './governance-spec.ts';

const FOLDER = '.github/ISSUE_TEMPLATE';
const PRIVATE_ROUTE = /github\.com\/[\w-]+\/OutboundLens\/security\/advisories\/new/;
const NEVER_INCLUDE = ['source code', 'secrets', 'internal addresses'];
const EVERY_FORM = ['product-version', 'editor-version', 'theme'];

interface Block {
  type?: string;
  id?: string;
  attributes?: { value?: string };
  validations?: { required?: boolean };
}

interface Form {
  title?: string;
  labels?: string[];
  body?: Block[];
}

interface Config {
  blank_issues_enabled?: boolean;
  contact_links?: { url?: string }[];
}

export function checkIssueForms(root: string): string[] {
  const problems: string[] = [];
  const read = (file: string): unknown => {
    const full = path.join(root, FOLDER, file);
    if (!existsSync(full)) {
      problems.push(`${FOLDER}/${file} does not exist`);
      return undefined;
    }
    return parse(readFileSync(full, 'utf8'));
  };

  const config = read('config.yml') as Config | undefined;
  if (config) {
    if (config.blank_issues_enabled !== false)
      problems.push(`${FOLDER}/config.yml does not turn blank issues off`);
    if (!config.contact_links?.some((link) => PRIVATE_ROUTE.test(link.url ?? '')))
      problems.push(`${FOLDER}/config.yml has no link to private vulnerability reporting`);
  }

  for (const kind of FEEDBACK_KINDS) {
    const form = read(`${kind}.yml`) as Form | undefined;
    if (!form) continue;
    const say = (what: string): void => {
      problems.push(`${FOLDER}/${kind}.yml: ${what}`);
    };
    if (!form.title?.toLowerCase().startsWith(`${kind}:`))
      say(`the title does not start "${kind}:"`);
    if (!form.labels?.includes(kind)) say(`no label "${kind}"`);
    const body = form.body ?? [];
    const warning = body
      .filter((block) => block.type === 'markdown')
      .map((block) => block.attributes?.value ?? '')
      .join(' ');
    for (const word of NEVER_INCLUDE)
      if (!warning.toLowerCase().includes(word)) say(`the warning does not name ${word}`);
    if (!PRIVATE_ROUTE.test(warning)) say('the warning does not point to private reporting');
    const needed = [...EVERY_FORM, kind === 'question' ? 'question' : 'steps'];
    for (const id of needed)
      if (!body.some((block) => block.id === id && block.validations?.required === true))
        say(`no required input "${id}"`);
  }
  return problems;
}
