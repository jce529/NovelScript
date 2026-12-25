/** A-16 표지 규칙. 브라우저와 서버가 함께 쓴다(서버는 lib/works/cover-image.ts에서 실제 내용으로 다시 확인한다). */
export const COVER_BUCKET = 'work-covers';
export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type CoverMimeType = (typeof COVER_MIME_TYPES)[number];
/** 가로 ÷ 세로 = 3:4 */
export const COVER_RATIO = 3 / 4;
export const COVER_OUTPUT = { width: 900, height: 1200 } as const;
/** Server Action 본문 한도(기본 1MB) 아래로 줄여서 보낸다. */
export const COVER_UPLOAD_TARGET_BYTES = 900 * 1024;

export const COVER_RULE_TEXT = 'JPG, PNG, WebP\u00a0· 5MB까지\u00a0· 세로로 긴 3:4 비율';
export const COVER_ERRORS = {
  type: 'JPG, PNG, WebP 이미지만 올릴 수 있어요.',
  size: '5MB보다 큰 이미지는 올릴 수 없어요.',
  ratio: '세로로 긴 3:4 비율 이미지만 올릴 수 있어요.',
  unreadable: '이미지를 읽지 못했어요. 다른 이미지로 다시 시도해 주세요.',
  failed: '표지를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
} as const;

/** 고른 원본 파일의 종류와 크기. 비율은 가운데를 잘라 맞추므로 여기서 막지 않는다. */
export function coverFileError(file: { type: string; size: number }): string | null {
  if (!(COVER_MIME_TYPES as readonly string[]).includes(file.type)) return COVER_ERRORS.type;
  if (file.size > COVER_MAX_BYTES) return COVER_ERRORS.size;
  return file.size === 0 ? COVER_ERRORS.unreadable : null;
}

/** 원본에서 가운데 3:4 영역. */
export function coverCrop(width: number, height: number) {
  const wide = width / height > COVER_RATIO;
  const w = wide ? height * COVER_RATIO : width;
  const h = wide ? height : width / COVER_RATIO;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
