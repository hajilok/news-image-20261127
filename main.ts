import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1024 * 1024;
const MAX_DIMENSION = 1024;
const EXPECTED_BYTES = 568431;
const EXPECTED_SHA256 = 'a09ea1f427fa9299465b5f42a28232a98d8f000fdbf40453086b4faced49a253';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SOI = Buffer.from([0xff, 0xd8]);

interface ImageHeader {
  format: 'png' | 'jpeg';
  width: number;
  height: number;
}

function parsePngDimensions(buf: Buffer): ImageHeader {
  if (buf.length < 24 || buf.subarray(12, 16).toString('ascii') !== 'IHDR') {
    throw new Error('Malformed PNG: missing IHDR chunk');
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const tail = buf.subarray(buf.length - 12);
  if (tail.subarray(4, 8).toString('ascii') !== 'IEND') {
    throw new Error('Malformed PNG: missing terminal IEND chunk');
  }
  return { format: 'png', width, height };
}

function parseJpegDimensions(buf: Buffer): ImageHeader {
  if (buf.length < 4 || buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) {
    throw new Error('Malformed JPEG: missing EOI marker');
  }
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      throw new Error(`Malformed JPEG marker at offset ${offset}`);
    }
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    const marker = buf[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    const segLen = buf.readUInt16BE(offset);
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { format: 'jpeg', width, height };
    }
    offset += segLen;
  }
  throw new Error('Malformed JPEG: missing SOF dimension frame');
}

function inspectImage(buf: Buffer): ImageHeader {
  if (buf.length === 0 || buf.length > MAX_BYTES) {
    throw new Error(`Image size ${buf.length} bytes exceeds limit ${MAX_BYTES}`);
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return parsePngDimensions(buf);
  }
  if (buf.length >= 2 && buf.subarray(0, 2).equals(JPEG_SOI)) {
    return parseJpegDimensions(buf);
  }
  throw new Error('Unsupported image format: expected PNG or JPEG');
}

function verifyPngChunks(buf: Buffer): void {
  let pos = 8;
  let sawIend = false;
  while (pos + 12 <= buf.length) {
    const chunkLen = buf.readUInt32BE(pos);
    const chunkType = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const nextPos = pos + 12 + chunkLen;
    if (nextPos > buf.length) {
      throw new Error(`Truncated PNG chunk ${chunkType} at offset ${pos}`);
    }
    pos = nextPos;
    if (chunkType === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend || pos !== buf.length) {
    throw new Error('Malformed PNG: incomplete chunk stream or trailing bytes after IEND');
  }
}

function emitNewsImage(): void {
  const repoDir = dirname(fileURLToPath(import.meta.url));
  const sourceImage = resolve(repoDir, 'entry.png');
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const destination = join(outputDir, 'entry.png');

  const payload = readFileSync(sourceImage);
  const header = inspectImage(payload);
  if (header.width < 1 || header.height < 1 || header.width > MAX_DIMENSION || header.height > MAX_DIMENSION) {
    throw new Error(`Image dimensions ${header.width}x${header.height} exceed ${MAX_DIMENSION}x${MAX_DIMENSION}`);
  }
  if (header.format === 'png') {
    verifyPngChunks(payload);
  }
  const actualDigest = createHash('sha256').update(payload).digest('hex');
  if (payload.length !== EXPECTED_BYTES || actualDigest !== EXPECTED_SHA256) {
    throw new Error(`Integrity mismatch: got ${payload.length} bytes (${actualDigest})`);
  }

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(destination, payload);
}

emitNewsImage();
