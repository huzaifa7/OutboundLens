/** Reads the editor's log folder for the planted secret (Feature 10, research R8). */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findSecretPiece } from '../../tests/editor-support/canary.ts';

export interface LogSearch {
  /** Files that hold a piece of the secret, relative to the folder. */
  found: string[];
  files: number;
  /** Everything that was read. */
  text: string;
}

export function searchLogs(folder: string): LogSearch {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
  if (files.length === 0) throw new Error(`There is no file in the log folder ${folder}`);
  const found: string[] = [];
  let text = '';
  for (const file of files) {
    const bytes = readFileSync(file);
    const read = `${bytes.toString('utf8')}\n${bytes.toString('utf16le')}`;
    if (findSecretPiece(read) !== undefined)
      found.push(path.relative(folder, file).replaceAll('\\', '/'));
    text += `${bytes.toString('utf8')}\n`;
  }
  return { found: found.sort(), files: files.length, text };
}
