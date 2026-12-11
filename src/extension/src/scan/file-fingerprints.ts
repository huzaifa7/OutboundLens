import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isInside } from './inside.ts';

/**
 * Enough about a file to tell later whether it is still what the scan read (F6 research R5). Held
 * in memory with the results that name the file; never logged, stored or sent anywhere.
 */
export interface FileFingerprint {
  /** SHA-256 of the contents; absent if the file could not be read. */
  hash?: string;
  /** It was written after the scan started, so what the scan read cannot be known. */
  modifiedDuringScan: boolean;
}

export type ReadFileState = (path: string) => Promise<{ bytes: Buffer; modified: number }>;

const readState: ReadFileState = async (path) => {
  // The contents first: a write before the time is read then counts as one made during the scan.
  const bytes = await readFile(path);
  return { bytes, modified: (await stat(path)).mtimeMs };
};

const hashOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** Where a path really leads, following any links. */
export const realPath = (path: string): Promise<string> => realpath(path);

/** How many files are read at once, so that a large scan does not swamp the disk. */
const AT_ONCE = 8;

/** The fingerprints of the files that one scan's results name. */
export class FileFingerprints {
  private readonly startedAt: number;
  private readonly read: ReadFileState;
  private readonly taken = new Map<string, Promise<FileFingerprint>>();
  private readonly waiting: (() => void)[] = [];
  private reading = 0;

  constructor(startedAt: number, read: ReadFileState = readState) {
    this.startedAt = startedAt;
    this.read = read;
  }

  /** Takes the fingerprint of a file in a workspace folder, unless it has been taken already. */
  add(folderPath: string, workspaceFolder: number, filePath: string): void {
    const key = `${String(workspaceFolder)}\0${filePath}`;
    const path = join(folderPath, filePath);
    if (this.taken.has(key) || !isInside(folderPath, path)) return;
    this.taken.set(key, this.take(path));
  }

  async of(workspaceFolder: number, filePath: string): Promise<FileFingerprint | undefined> {
    return this.taken.get(`${String(workspaceFolder)}\0${filePath}`);
  }

  private async take(path: string): Promise<FileFingerprint> {
    // A finished read hands its place to the next in line.
    if (this.reading < AT_ONCE) this.reading++;
    else await new Promise<void>((go) => this.waiting.push(go));
    try {
      const { bytes, modified } = await this.read(path);
      return { hash: hashOf(bytes), modifiedDuringScan: modified > this.startedAt };
    } catch {
      return { modifiedDuringScan: false };
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.reading--;
    }
  }
}

/** Whether a file may no longer be what the scan read. */
export async function changedSince(
  path: string,
  fingerprint: FileFingerprint | undefined,
): Promise<boolean> {
  if (fingerprint?.hash === undefined || fingerprint.modifiedDuringScan) return true;
  try {
    return hashOf(await readFile(path)) !== fingerprint.hash;
  } catch {
    return true;
  }
}
