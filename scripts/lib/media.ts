/**
 * The record of what the pictures in `docs/media/` were made from, and the check that they still
 * match it (Feature 10, spec FR-022, research R11).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const MAX_PICTURE_BYTES = 400 * 1024;
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024;

export interface PanelBuild {
  script: string;
  style: string;
}

export interface MediaRecord {
  sample: string;
  panel: PanelBuild;
  pictures: string[];
  /** A person's statement that a later panel build does not change what the pictures show. */
  unaffectedSince?: PanelBuild & { reason: string; name: string };
}

const sha256 = (content: string | Buffer): string =>
  createHash('sha256').update(content).digest('hex');

/** One checksum of the files under `folder`: their names and text, whatever their line endings. */
export function folderHash(folder: string): string {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => [path.relative(folder, file).replaceAll('\\', '/'), file] as const)
    // A build of the sample leaves folders that are no part of it.
    .filter(([name]) => !/(^|\/)(bin|obj)\//.test(name))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return sha256(
    files
      .map(
        ([name, file]) =>
          `${name}\n${sha256(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'))}\n`,
      )
      .join(''),
  );
}

const PANEL = { script: 'main.js', style: 'main.css' } as const;

function panelBuild(root: string): PanelBuild {
  const folder = path.join(root, 'src', 'extension', 'dist', 'webview');
  return {
    script: sha256(readFileSync(path.join(folder, PANEL.script))),
    style: sha256(readFileSync(path.join(folder, PANEL.style))),
  };
}

export function mediaRecord(root: string, pictures: readonly string[]): MediaRecord {
  return {
    sample: folderHash(path.join(root, 'samples', 'shop-demo')),
    panel: panelBuild(root),
    pictures: [...pictures],
  };
}

/** What is wrong with the pictures or their record; empty when nothing is. Needs a built panel. */
export function checkMedia(root: string): string[] {
  const folder = path.join(root, 'docs', 'media');
  const file = path.join(folder, 'media.json');
  if (!existsSync(file)) return ['docs/media/media.json is missing: run npm run release:media'];
  const record = JSON.parse(readFileSync(file, 'utf8')) as MediaRecord;
  const problems: string[] = [];
  const now = mediaRecord(root, record.pictures);
  if (record.sample !== now.sample)
    problems.push('the sample changed since the pictures were made: run npm run release:media');

  const said = record.unaffectedSince;
  const stated = said !== undefined && said.reason.trim() !== '' && said.name.trim() !== '';
  for (const part of ['script', 'style'] as const) {
    if (record.panel[part] === now.panel[part] || (stated && said[part] === now.panel[part]))
      continue;
    problems.push(
      `the panel's ${PANEL[part]} changed since the pictures were made: run npm run release:media, ` +
        `or record in unaffectedSince why it does not affect them`,
    );
  }

  let total = 0;
  for (const name of record.pictures) {
    const at = path.join(folder, name);
    if (!existsSync(at)) {
      problems.push(`docs/media/${name} is missing`);
      continue;
    }
    const picture = readFileSync(at);
    total += picture.length;
    if (picture.subarray(1, 4).toString('latin1') !== 'PNG')
      problems.push(`docs/media/${name} is not a PNG file`);
    else if (picture.length > MAX_PICTURE_BYTES)
      problems.push(`docs/media/${name} is larger than 400 KB`);
  }
  if (total > MAX_TOTAL_BYTES) problems.push('the pictures are larger than 2 MB together');
  return problems;
}
