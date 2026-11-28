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
  const tail = bytes.subarray(bytes.length - 12);
  if (tail.subarray(4, 8).toString('ascii') !== 'IEND') {
    throw new Error('entry.png has no terminal PNG IEND chunk');
  }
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
