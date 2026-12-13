/**
 * What the listing page (`src/extension/README.md`) has to say (Feature 10, spec FR-019, FR-021).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MIN_PICTURES = 3;
const MIN_DESCRIPTION = 20;

const REQUIRED: [string, RegExp][] = [
  ['the early-release status', /early release/i],
  ['the sample folder to start with', /shop-demo/],
  ['the command OutboundLens: Open', /OutboundLens: Open/],
  ['the command OutboundLens: Scan Workspace', /OutboundLens: Scan Workspace/],
  // The message about a missing runtime sends people to this heading (REQUIREMENTS_URL).
  ['a "## Requirements" heading', /^## Requirements\r?$/m],
  ['the required editor version', /VS Code 1\.149/],
  ['the required runtime', /\.NET 10/],
  ['that it is off in Restricted Mode', /Restricted Mode/],
  ['the supported operating systems', /Windows and Linux/],
  ['that macOS is not verified', /macOS/],
  ['that it does not run in virtual workspaces', /virtual workspaces/i],
  ['that it does not run in VS Code for the Web', /for the Web/],
  ['a link to the privacy page', /\]\([^)]*docs\/privacy\.md[^)]*\)/],
  ['a link to the limits (what is supported)', /\]\([^)]*docs\/supported\.md[^)]*\)/],
  ['where to give feedback (the issue tracker)', /github\.com\/[\w-]+\/OutboundLens\/issues/],
];

/** What is missing from the page; empty when nothing is. */
export function checkListing(root: string, page: string): string[] {
  const manifest = path.join(root, 'src', 'extension', 'package.json');
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
  const problems = REQUIRED.filter(([, pattern]) => !pattern.test(page)).map(
    ([what]) => `the listing page does not say: ${what}`,
  );
  if (!page.includes(`Version ${version}`))
    problems.push(`the listing page does not say: Version ${version}`);

  const pictures = [...page.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].filter((m) =>
    (m[2] ?? '').includes('docs/media/'),
  );
  if (pictures.length < MIN_PICTURES)
    problems.push(`the listing page shows fewer than ${String(MIN_PICTURES)} pictures`);
  for (const [, description = '', target = ''] of pictures) {
    if (description.trim().length < MIN_DESCRIPTION)
      problems.push(`the listing page does not describe ${target} in enough words`);
  }
  return problems;
}
