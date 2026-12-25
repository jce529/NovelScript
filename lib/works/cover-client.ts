import { COVER_ERRORS, COVER_OUTPUT, COVER_UPLOAD_TARGET_BYTES, coverCrop, coverFileError } from './cover-rules';

export type PreparedCover = { ok: true; blob: Blob } | { ok: false; error: string };

/** 고른 이미지의 가운데를 3:4로 잘라 최대 900×1200 JPEG로 줄인다. 촬영 위치 같은 사진 속 정보도 함께 빠진다. */
export async function prepareCover(file: File): Promise<PreparedCover> {
  const error = coverFileError(file);
  if (error) return { ok: false, error };
  try {
    const bitmap = await createImageBitmap(file);
    const crop = coverCrop(bitmap.width, bitmap.height);
    const unit = Math.max(1, Math.floor(Math.min(COVER_OUTPUT.width, crop.width) / 3));
    const canvas = document.createElement('canvas');
    canvas.width = unit * 3;
    canvas.height = unit * 4;
    const context = canvas.getContext('2d');
    if (!context) return { ok: false, error: COVER_ERRORS.unreadable };
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.9, 0.8, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= COVER_UPLOAD_TARGET_BYTES) return { ok: true, blob };
    }
  } catch {
    // 아래 문구로 알린다.
  }
  return { ok: false, error: COVER_ERRORS.unreadable };
}
