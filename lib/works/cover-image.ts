import { COVER_ERRORS, COVER_MAX_BYTES, COVER_RATIO, type CoverMimeType } from './cover-rules';

export interface CoverImageInfo { mime: CoverMimeType; extension: 'jpg' | 'png' | 'webp'; width: number; height: number }

const MAX_SIDE = 6000;

function readPng(b: Buffer): CoverImageInfo | null {
  if (b.length < 45 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  if (b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { mime: 'image/png', extension: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** 첫 SOF 표식에서 크기를 읽는다. */
function readJpeg(b: Buffer): CoverImageInfo | null {
  if (b.length < 20 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { mime: 'image/jpeg', extension: 'jpg', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    }
    const length = b.readUInt16BE(i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

function readWebp(b: Buffer): CoverImageInfo | null {
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
  const base = { mime: 'image/webp', extension: 'webp' } as const;
  switch (b.toString('latin1', 12, 16)) {
    case 'VP8X':
      return { ...base, width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    case 'VP8L': {
      if (b[20] !== 0x2f) return null;
      const bits = b.readUInt32LE(21);
      return { ...base, width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
    }
    case 'VP8 ':
      if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
      return { ...base, width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    default:
      return null;
  }
}

/** 파일 이름이나 브라우저가 알려 준 종류를 믿지 않고 내용으로만 판단한다. */
export function inspectCoverImage(
  bytes: Uint8Array,
): { ok: true; info: CoverImageInfo } | { ok: false; error: string } {
  if (bytes.byteLength > COVER_MAX_BYTES) return { ok: false, error: COVER_ERRORS.size };
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const info = readPng(buffer) ?? readJpeg(buffer) ?? readWebp(buffer);
  if (!info) return { ok: false, error: COVER_ERRORS.type };
  if (info.width < 1 || info.height < 1 || info.width > MAX_SIDE || info.height > MAX_SIDE) {
    return { ok: false, error: COVER_ERRORS.unreadable };
  }
  // 반올림 오차(가로세로 1px)까지만 봐준다.
  if (Math.abs(info.width - info.height * COVER_RATIO) > 1) return { ok: false, error: COVER_ERRORS.ratio };
  return { ok: true, info };
}
