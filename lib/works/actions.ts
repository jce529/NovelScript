import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { seedTemplateFiles } from '@/lib/kb/templates';
import { GENRES } from '@/lib/works/genres';
import { AGE_RATINGS, AGE_RATING_REQUIRED_MESSAGE, isAgeRating } from '@/lib/works/age-rating';
import { dbFailure } from '@/lib/errors/db-failure';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '@/lib/auth/write-access';

export { GENRES };

const createWorkSchema = z.object({
  ownerId: z.string().uuid(),
  title: z.string().trim().min(1, '작품 제목을 입력해주세요.'),
  synopsis: z.string().trim().optional().nullable(),
  genre: z.enum(GENRES).optional().nullable(),
  ageRating: z.enum(AGE_RATINGS, { error: AGE_RATING_REQUIRED_MESSAGE }),
});

export interface CreateWorkResult {
  ok: boolean;
  workId?: string;
  error?: string;
  code?: WriteDenialCode;
}

/** D-01/D-02/D-03: explicit, separate creation flow; title and (A-17) age rating are required.
 * The cover is uploaded afterwards (lib/works/cover.ts) because its file path needs the work id.
 * Seeds the work's 6 fixed folders via the create_work RPC, then seeds the
 * work-level template/ folder with 5 editable canonical templates (D-10). */
export async function createWork(
  supabase: SupabaseClient,
  input: { ownerId: string; title: string; synopsis?: string | null; genre?: string | null; ageRating: string | null }
): Promise<CreateWorkResult> {
  const parsed = createWorkSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? '작품 제목을 입력해주세요.' };
  }
  const { ownerId, title, synopsis, genre, ageRating } = parsed.data;
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);

  const { data: workId, error } = await supabase.rpc('create_work', {
    p_owner_id: ownerId,
    p_title: title,
    p_synopsis: synopsis ?? null,
    p_cover_image_url: null,
    p_genre: genre ?? null,
    p_age_rating: ageRating,
  });
  if (error || !workId) {
    return dbFailure('works/create', error, '작품을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  }

  const { data: templateFolder } = await supabase
    .from('kb_nodes')
    .select('id')
    .eq('work_id', workId)
    .eq('category', 'template')
    .eq('node_type', 'folder')
    .is('parent_id', null)
    .is('deleted_at', null)
    .maybeSingle();

  if (templateFolder) {
    await seedTemplateFiles(supabase, {
      ownerId,
      workId,
      scope: 'work',
      templateRootId: templateFolder.id,
    });
  }

  return { ok: true, workId };
}

export async function listWorks(supabase: SupabaseClient, { ownerId }: { ownerId: string }) {
  const { data, error } = await supabase
    .from('works')
    .select('id, title, synopsis, cover_image_url, genre, created_at')
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getWork(supabase: SupabaseClient, { ownerId, workId }: { ownerId: string; workId: string }) {
  const { data } = await supabase
    .from('works')
    .select('id, title, synopsis, cover_image_url, genre, age_rating, cover_removed_reason, owner_id, comments_enabled')
    .eq('id', workId)
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .maybeSingle();
  return data ?? null;
}

export interface PublicWork {
  id: string;
  title: string;
  synopsis: string | null;
  coverImageUrl: string | null;
  genre: string | null;
  ageRating: string | null;
  ownerId: string;
  /** D-12: work-wide administrator blind. Direct entry shows an unavailable/review notice. */
  blinded: boolean;
  /** Public blind reason only. */
  blindReason: string | null;
}

/** READ-01/READ-02: NO ownerId gate — any non-deleted work is publicly readable.
 * Distinct from the existing owner-scoped getWork; do not merge these two functions. */
export async function getPublicWork(
  supabase: SupabaseClient,
  { workId }: { workId: string }
): Promise<PublicWork | null> {
  const { data, error } = await supabase
    .from('works')
    .select('id, title, synopsis, cover_image_url, genre, age_rating, owner_id, admin_blinded, admin_blind_reason')
    .eq('id', workId)
    .is('deleted_at', null)
    .maybeSingle();
  // 조회 실패를 null로 돌려주면 DB 장애가 "없는 작품"(404)으로 보인다.
  if (error) throw new Error('public_work_unavailable');
  if (!data) return null;
  const blinded = data.admin_blinded === true;
  // A blinded work keeps only safe entry metadata; synopsis/cover may be the reported content.
  return {
    id: data.id, title: data.title, synopsis: blinded ? null : data.synopsis,
    coverImageUrl: blinded ? null : data.cover_image_url, genre: data.genre, ageRating: data.age_rating ?? null, ownerId: data.owner_id,
    blinded, blindReason: blinded ? data.admin_blind_reason ?? null : null,
  };
}

/** APAGE-01: optional public author DTO; keep the existing work queries unchanged. */
export interface PublicWorkAuthor {
  authorId: string | null;
  penName: string | null;
}

export async function getPublicWorkAuthor(
  supabase: SupabaseClient,
  work: Pick<PublicWork, 'ownerId' | 'blinded'>,
): Promise<PublicWorkAuthor> {
  if (!work.blinded) {
    const { getAuthorProfile } = await import('@/lib/author/queries');
    const result = await getAuthorProfile(supabase, work.ownerId);
    // The public RPC excludes unnamed/deleted profiles and authors without visible works.
    if (result.ok) return { authorId: result.profile.authorId, penName: result.profile.penName };
  }
  return { authorId: null, penName: null };
}

export type SetWorkAgeRatingResult = { ok: true } | { ok: false; error: string; code?: WriteDenialCode };

/** A-17: ownerId는 반드시 서버 세션에서 온 값이어야 한다. 고른 등급은 바꿀 수만 있고 비울 수 없다(0080). */
export async function setWorkAgeRating(
  supabase: SupabaseClient,
  { ownerId, workId, ageRating }: { ownerId: string; workId: string; ageRating: unknown },
): Promise<SetWorkAgeRatingResult> {
  if (!isAgeRating(ageRating)) return { ok: false, error: AGE_RATING_REQUIRED_MESSAGE };
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  const { data, error } = await supabase
    .from('works')
    .update({ age_rating: ageRating })
    .eq('id', workId)
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();
  if (error) return dbFailure('works/age-rating', error, '연령 등급을 저장하지 못했어요. 다시 시도해 주세요.');
  return data ? { ok: true } : { ok: false, error: '작품을 찾을 수 없어요.' };
}

export type SetWorkCommentsEnabledResult =
  | { ok: true; commentsEnabled: boolean }
  | {
      ok: false;
      code: WriteDenialCode | 'unauthenticated' | 'invalid_input' | 'forbidden' | 'update_failed';
      error: string;
    };

const COMMENTS_SAVE_ERROR = '댓글 허용 설정을 저장하지 못했어요. 다시 시도해 주세요.';

/** 29-07 (CMT-06): 작가 본인 작품의 `works.comments_enabled` 단일 boolean만 갱신하고 DB가 돌려준 실제 값을 반환한다.
 * ownerId는 반드시 서버 세션에서 온 값이어야 한다. */
export async function setWorkCommentsEnabled(
  supabase: SupabaseClient,
  input: { ownerId: string; workId: string; enabled: unknown },
): Promise<SetWorkCommentsEnabledResult> {
  const workId = typeof input.workId === 'string' ? input.workId.trim() : '';
  if (!workId || typeof input.enabled !== 'boolean') {
    return { ok: false, code: 'invalid_input', error: COMMENTS_SAVE_ERROR };
  }
  const ownerId = typeof input.ownerId === 'string' ? input.ownerId.trim() : '';
  if (!ownerId) return { ok: false, code: 'unauthenticated', error: COMMENTS_SAVE_ERROR };

  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);

  const { data, error } = await supabase
    .from('works')
    .update({ comments_enabled: input.enabled })
    .eq('id', workId)
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .select('id, comments_enabled')
    .maybeSingle();
  if (error) return { ok: false, code: 'update_failed', error: COMMENTS_SAVE_ERROR };
  if (!data) return { ok: false, code: 'forbidden', error: COMMENTS_SAVE_ERROR };
  return { ok: true, commentsEnabled: data.comments_enabled === true };
}
