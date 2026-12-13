/**
 * Reading a zip (a VSIX) from its central directory, with checksums, for the release checks
 * (Feature 10, research R1 and R13). Only Node's own zlib is used; ZIP64 is not supported.
 */
import { createHash } from 'node:crypto';
import { crc32, inflateRawSync } from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const STORED = 0;
const DEFLATED = 8;

export interface ZipEntry {
  readonly name: string;
  readonly size: number;
  readonly compressedSize: number;
  readonly crc: number;
  readonly method: number;
  /** The MS-DOS date (high half) and time (low half) recorded for the entry. */
  readonly time: number;
  readonly localOffset: number;
}

export interface EntryDescription {
  readonly name: string;
  readonly size: number;
  readonly crc: number;
  readonly time: number;
  readonly sha256: string;
}

export function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Every entry of the central directory, in its order. */
export function zipDirectory(zip: Buffer): ZipEntry[] {
  const earliest = Math.max(0, zip.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = zip.length - 22; i >= earliest; i--) {
    if (zip.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip archive: end of central directory not found');
  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff)
    throw new Error('ZIP64 archives are not supported');

  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error('Corrupt zip archive: bad central directory entry');
    }
    const nameLength = zip.readUInt16LE(offset + 28);
    entries.push({
      name: zip.toString('utf8', offset + 46, offset + 46 + nameLength),
      method: zip.readUInt16LE(offset + 10),
      time: zip.readUInt32LE(offset + 12),
      crc: zip.readUInt32LE(offset + 16),
      compressedSize: zip.readUInt32LE(offset + 20),
      size: zip.readUInt32LE(offset + 24),
      localOffset: zip.readUInt32LE(offset + 42),
    });
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  return entries;
}

function contentOf(zip: Buffer, entry: ZipEntry): Buffer {
  const at = entry.localOffset;
  if (at + 30 > zip.length || zip.readUInt32LE(at) !== LOCAL_SIGNATURE) {
    throw new Error(`Corrupt zip archive: no local header for ${entry.name}`);
  }
  const start = at + 30 + zip.readUInt16LE(at + 26) + zip.readUInt16LE(at + 28);
  const stored = zip.subarray(start, start + entry.compressedSize);
  let data: Buffer;
  if (entry.method === STORED) data = stored;
  else if (entry.method === DEFLATED) data = inflateRawSync(stored);
  else throw new Error(`Unsupported compression method ${String(entry.method)} for ${entry.name}`);
  if (data.length !== entry.size || crc32(data) !== entry.crc) {
    throw new Error(`Corrupt zip archive: ${entry.name} does not match its size and checksum`);
  }
  return data;
}

/** The content of one entry, checked against its recorded size and CRC. */
export function readZipEntry(zip: Buffer, name: string): Buffer {
  const entry = zipDirectory(zip).find((e) => e.name === name);
  if (entry === undefined) throw new Error(`No entry ${name} in the zip archive`);
  return contentOf(zip, entry);
}

/** Every entry with the SHA-256 of its content. */
export function describeZip(zip: Buffer): EntryDescription[] {
  return zipDirectory(zip).map((entry) => ({
    name: entry.name,
    size: entry.size,
    crc: entry.crc,
    time: entry.time,
    sha256: sha256(contentOf(zip, entry)),
  }));
}
