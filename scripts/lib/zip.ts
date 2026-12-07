/**
 * scripts/lib/zip.ts — a minimal zip writer/reader for the release's portable
 * and Foundry bridge zips. Node has deflate and crc32 built in; the container
 * format is a few headers, so this avoids a dependency and the tar.exe-vs-GNU-tar
 * mix-up on Windows PATHs. No zip64, so entries and the archive must stay under 4 GB.
 */
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

export type ZipEntry = { name: string; data: Buffer };

/** MS-DOS time and date, as zip stores them (2-second resolution, local time). */
function dosDateTime(date: Date) {
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const day =
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();
  return { time, day };
}

/** Builds a zip archive. Names use forward slashes; files only, no directory entries. */
export function zip(entries: ZipEntry[], date = new Date()): Buffer {
  const { time, day } = dosDateTime(date);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const fileName = Buffer.from(name.replace(/\\/g, '/'), 'utf8');
    const packed = deflateRawSync(data);
    // Store tiny files whose deflate output is bigger than the original.
    const stored = packed.length >= data.length;
    const body = stored ? data : packed;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    locals.push(local, fileName, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, fileName);

    offset += local.length + fileName.length + body.length;
  }

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

type CentralEntry = {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  localOffset: number;
};

function findEndOfCentralDirectory(archive: Buffer): number {
  const minPos = Math.max(0, archive.length - 22 - 0xffff);
  for (let pos = archive.length - 22; pos >= minPos; pos--) {
    if (archive.readUInt32LE(pos) === 0x06054b50) {
      const commentLen = archive.readUInt16LE(pos + 20);
      if (pos + 22 + commentLen === archive.length) return pos;
    }
  }
  throw new Error(
    'Not a valid ZIP archive (missing end of central directory).',
  );
}

function readCentralDirectory(archive: Buffer): CentralEntry[] {
  if (archive.length < 22) throw new Error('ZIP archive is truncated.');
  const end = findEndOfCentralDirectory(archive);
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const entries: CentralEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > archive.length || archive.readUInt32LE(at) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory header.');
    }
    const method = archive.readUInt16LE(at + 10);
    const crc = archive.readUInt32LE(at + 16);
    const compressedSize = archive.readUInt32LE(at + 20);
    const nameLen = archive.readUInt16LE(at + 28);
    const extraLen = archive.readUInt16LE(at + 30);
    const commentLen = archive.readUInt16LE(at + 32);
    const localOffset = archive.readUInt32LE(at + 42);
    const name = archive.toString('utf8', at + 46, at + 46 + nameLen);
    entries.push({ name, method, crc, compressedSize, localOffset });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Lists every entry name in a ZIP archive via its central directory (no decompression). */
export function listZipEntries(archive: Buffer): string[] {
  return readCentralDirectory(archive).map((e) => e.name);
}

/** Reads and CRC-checks one named entry from a ZIP archive, or returns null if absent. */
export function readZipEntry(archive: Buffer, name: string): Buffer | null {
  const entry = readCentralDirectory(archive).find((e) => e.name === name);
  if (!entry) return null;
  const off = entry.localOffset;
  if (off + 30 > archive.length || archive.readUInt32LE(off) !== 0x04034b50) {
    throw new Error(`Corrupt local header for ZIP entry "${name}".`);
  }
  const localNameLen = archive.readUInt16LE(off + 26);
  const localExtraLen = archive.readUInt16LE(off + 28);
  const start = off + 30 + localNameLen + localExtraLen;
  const body = archive.subarray(start, start + entry.compressedSize);
  let data: Buffer;
  if (entry.method === 0) data = Buffer.from(body);
  else if (entry.method === 8) data = inflateRawSync(body);
  else
    throw new Error(
      `Unsupported ZIP compression method ${entry.method} for "${name}".`,
    );
  if (crc32(data) !== entry.crc) {
    throw new Error(`CRC-32 mismatch for ZIP entry "${name}".`);
  }
  return data;
}
