import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '@/lib/auth/write-access';
import { dbFailure, logDbError } from '@/lib/errors/db-failure';
import { getWork } from './actions';
import { inspectCoverImage } from './cover-image';
import { COVER_BUCKET, COVER_ERRORS } from './cover-rules';

export type CoverResult =
  | { ok: true; coverImageUrl: string | null }
  | { ok: false; error: string; code?: WriteDenialCode };

const WORK_NOT_FOUND = '작품을 찾을 수 없어요.';
const YEAR_SECONDS = '31536000';

/** 우리 버킷의 공개 주소에서 저장 경로를 꺼낸다. 다른 주소면 null이라 아무것도 지우지 않는다. */
export function coverObjectPath(url: string | null | undefined): string | null {
  const match = /\/storage\/v1\/object\/public\/work-covers\/([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp))$/.exec(url ?? '');
  return match?.[1] ?? null;
}

/** 더 이상 쓰지 않는 표지 파일을 지운다. 실패해도 표지 변경은 그대로 두고 기록만 남긴다. */
export async function removeCoverObject(admin: SupabaseClient, url: string | null | undefined): Promise<void> {
  const path = coverObjectPath(url);
  if (!path) return;
  const { error } = await admin.storage.from(COVER_BUCKET).remove([path]);
  if (error) logDbError('works/cover-remove-file', { message: error.message });
}

async function authorize(supabase: SupabaseClient, ownerId: string, workId: string): Promise<CoverResult | null> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  return (await getWork(supabase, { ownerId, workId })) ? null : { ok: false, error: WORK_NOT_FOUND };
}

async function saveCoverUrl(admin: SupabaseClient, ownerId: string, workId: string, url: string | null): Promise<CoverResult> {
  const { data: previous, error } = await admin.rpc('set_work_cover', {
    p_owner_id: ownerId, p_work_id: workId, p_cover_url: url,
  });
  if (error) {
    return dbFailure('works/cover', error, error.message?.includes('work_not_found') ? WORK_NOT_FOUND : COVER_ERRORS.failed);
  }
  if (previous !== url) await removeCoverObject(admin, previous as string | null);
  return { ok: true, coverImageUrl: url };
}

/** `supabase`는 로그인 세션, `admin`은 service role. 소유자는 세션과 DB 함수에서 두 번 확인한다. */
export async function uploadWorkCover(
  supabase: SupabaseClient, admin: SupabaseClient,
  { ownerId, workId, bytes }: { ownerId: string; workId: string; bytes: Uint8Array },
): Promise<CoverResult> {
  const denied = await authorize(supabase, ownerId, workId);
  if (denied) return denied;
  const image = inspectCoverImage(bytes);
  if (!image.ok) return image;

  const path = `${workId}/${randomUUID()}.${image.info.extension}`;
  const bucket = admin.storage.from(COVER_BUCKET);
  const { error } = await bucket.upload(path, bytes, { contentType: image.info.mime, cacheControl: YEAR_SECONDS, upsert: false });
  if (error) {
    logDbError('works/cover-upload', { message: error.message });
    return { ok: false, error: COVER_ERRORS.failed };
  }
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const saved = await saveCoverUrl(admin, ownerId, workId, url);
  if (!saved.ok) await removeCoverObject(admin, url);
  return saved;
}

export async function resetWorkCover(
  supabase: SupabaseClient, admin: SupabaseClient, { ownerId, workId }: { ownerId: string; workId: string },
): Promise<CoverResult> {
  return (await authorize(supabase, ownerId, workId)) ?? saveCoverUrl(admin, ownerId, workId, null);
}
