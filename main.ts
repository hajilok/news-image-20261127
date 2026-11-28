// news-image-20261127 — program (Node 22, standard library only).
// The entry image lives beside this file as entry.png; this program copies it
// to the output directory as entry.png. It checks the file is a whole PNG of
// at most 1 MiB and 1024 by 1024 pixels before copying, and throws otherwise.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ONE_MIB = 1024 * 1024;
const MAX_SIDE = 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// CRC-32 (IEEE 802.3) table, built once at load: PNG chunk checksums use it.
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Walk the whole PNG chunk stream: every chunk must fit, carry a correct CRC,
// and the stream must end exactly at IEND with no trailing bytes.
function verifyChunkStream(bytes: Buffer): void {
  let pos = 8;
  let sawIend = false;
  while (pos + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(pos);
    const type = bytes.subarray(pos + 4, pos + 8).toString('ascii');
    const next = pos + 12 + length;
    if (next > bytes.length) throw new Error(`truncated PNG chunk ${type} at ${pos}`);
    const stored = bytes.readUInt32BE(pos + 8 + length);
    const actual = crc32(bytes.subarray(pos + 4, pos + 8 + length));
    if (stored !== actual) throw new Error(`PNG chunk ${type} has a bad CRC`);
    pos = next;
    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend || pos !== bytes.length) {
    throw new Error('entry.png has an incomplete chunk stream or trailing bytes after IEND');
  }
}

function readEntryImage(): Buffer {
  const here = dirname(fileURLToPath(import.meta.url));
  const bytes = readFileSync(join(here, 'entry.png'));
  if (bytes.length === 0 || bytes.length > ONE_MIB) {
    throw new Error(`entry.png is ${bytes.length} bytes; limit is ${ONE_MIB}`);
  }
  if (!bytes.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('entry.png is not a PNG file');
  }
  if (bytes.subarray(12, 16).toString('ascii') !== 'IHDR') {
    throw new Error('entry.png has no PNG IHDR chunk');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error(`entry.png is ${width}x${height}; limit is ${MAX_SIDE}x${MAX_SIDE}`);
  }
  verifyChunkStream(bytes);
  return bytes;
}

function main(): void {
  const image = readEntryImage();
  const digest = createHash('sha256').update(image).digest('hex');
  console.log(`entry.png: ${image.length} bytes, sha256 ${digest}`);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'entry.png'), image);
}

main();
