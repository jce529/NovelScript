import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getChapterAccessState, readChapterContent, type ReaderAccessState } from '../access/actions';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '../auth/write-access';
import { dbFailure } from '../errors/db-failure';
import { listRetainedChapters } from '../reader/retained-chapters';
import { MOVE_COPY, normalizeChapterFolder } from '../kb/move-rules';
import type { SaveBase } from '../studio/editor-session';
import { AGE_RATING_REQUIRED_MESSAGE } from '../works/age-rating';
import { matchesBase, saveConflict } from '../studio/save-conflict';

// Client-safe home of the tiers (the chapter page imports them; this module now reaches node:crypto).
export { PRICE_TIERS } from './price-tiers';

export const VERIFICATION_REQUIRED_PAID_MESSAGE =
  '카카오·구글 계정을 연결해 본인 확인을 마친 계정만 유료 회차를 발행할 수 있어요. 무료로 발행하거나 본인 확인 후 다시 시도해 주세요.';

const ERROR_CREATE_FAILED = '회차를 만들지 못했어요. 잠시 후 다시 시도해주세요.';
const ERROR_INVALID_FOLDER = '선택한 폴더를 찾을 수 없어요. 새로고침 후 다시 시도해주세요.';

const createChapterSchema = z.object({
  ownerId: z.string().uuid(),
  workId: z.string().uuid(),
  title: z.string().trim().min(1, '회차 제목을 입력해주세요.'),
  folderId: z.string().uuid().nullable().optional(),
});

export interface ChapterMutationResult {
  ok: boolean;
  error?: string;
  chapterId?: string;
  code?: WriteDenialCode;
  /** BUG-06: the stored body is no longer the editor's base; nothing was saved. */
  conflict?: boolean;
  currentHash?: string;
  /** Phase 25 (D-14): paid publish refused because the account is not identity-verified. */
  verificationRequired?: boolean;
  /** A-17: publish refused because the work has no age rating yet (0080). */
  ageRatingRequired?: boolean;
}

async function assertWorkOwnership(supabase: SupabaseClient, { ownerId, workId }: { ownerId: string; workId: string }) {
  const { data } = await supabase.from('works').select('id').eq('id', workId).eq('owner_id', ownerId).is('deleted_at', null).maybeSingle();
  return Boolean(data);
}

/** D-05: a chapter's folder_id, when set, must reference a real 회차-category
 * kb_nodes folder belonging to the SAME work — Postgres CHECK constraints
 * can't reference another table's row, so this is enforced here
 * (RESEARCH.md §3), exactly mirroring assertWorkOwnership's shape. */
async function assertChapterFolder(
  supabase: SupabaseClient,
  { workId, folderId }: { workId: string; folderId: string }
): Promise<boolean> {
  const { data } = await supabase
    .from('kb_nodes')
    .select('id')
    .eq('id', folderId)
    .eq('work_id', workId)
    .eq('category', '회차')
    .eq('node_type', 'folder')
    .is('deleted_at', null)
    .maybeSingle();
  return Boolean(data);
}

/** CONT-01: default order = current max + 1 for this work (or 0 if first). */
export async function createChapter(
  supabase: SupabaseClient,
  input: { ownerId: string; workId: string; title: string; folderId?: string | null }
): Promise<ChapterMutationResult> {
  const parsed = createChapterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const access = await checkWriteAccess(supabase, input.ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await assertWorkOwnership(supabase, input))) return { ok: false, error: '작품을 찾을 수 없어요.' };

  const folderId = parsed.data.folderId ?? null;
  if (folderId && !(await assertChapterFolder(supabase, { workId: input.workId, folderId }))) {
    return { ok: false, error: ERROR_INVALID_FOLDER };
  }

  // BUG-01: order assignment happens in one DB transaction (migration 0020) so concurrent
  // creates get consecutive orders instead of colliding on chapters_work_order_uniq.
  try {
    const { data, error } = await supabase.rpc('create_chapter_atomic', {
      p_owner_id: input.ownerId, p_work_id: input.workId, p_title: parsed.data.title, p_folder_id: folderId,
    });
    if (error) return dbFailure('chapters/create', error, createChapterErrorMessage(error.message));
    if (typeof data !== 'string') return { ok: false, error: ERROR_CREATE_FAILED };
    return { ok: true, chapterId: data };
  } catch {
    return { ok: false, error: ERROR_CREATE_FAILED };
  }
}

function createChapterErrorMessage(message: string | undefined): string {
  if (message?.includes('work_not_found')) return '작품을 찾을 수 없어요.';
  if (message?.includes('invalid_folder')) return ERROR_INVALID_FOLDER;
  if (message?.includes('invalid_title')) return '회차 제목을 입력해주세요.';
  return ERROR_CREATE_FAILED;
}

async function findOwnedChapter(supabase: SupabaseClient, { ownerId, chapterId }: { ownerId: string; chapterId: string }) {
  const { data } = await supabase
    .from('chapters')
    .select('id, work_id, works!inner(owner_id)')
    .eq('id', chapterId)
    .eq('works.owner_id', ownerId)
    .is('deleted_at', null)
    .maybeSingle();
  return data;
}

const CHAPTER_NOT_FOUND = '회차를 찾을 수 없어요.';
const CHAPTER_SAVE_FAILED = '저장하지 못했어요. 잠시 후 다시 시도해주세요.';
const CHAPTER_PUBLISH_FAILED = '회차를 발행하지 못했어요. 잠시 후 다시 시도해 주세요.';
const CHAPTER_UNPUBLISH_FAILED = '발행을 취소하지 못했어요. 잠시 후 다시 시도해 주세요.';
const CHAPTER_REORDER_FAILED = '회차 순서를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.';

/** D-19: plain-text content, no rendering. D-21: works identically whether the
 * chapter is currently published or not — no unpublish-first requirement.
 *
 * BUG-06: with `base` (every editor save), the body is written only if the stored body still matches
 * the base; otherwise a conflict is returned and nothing changes. `updated_at` read before the body
 * is the row version for the conditional update, so a change landing between the check and the
 * write also ends as a conflict instead of a silent overwrite. */
export async function saveChapterContent(
  supabase: SupabaseClient,
  { ownerId, chapterId, content, base }: { ownerId: string; chapterId: string; content: string; base?: SaveBase }
): Promise<ChapterMutationResult> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await findOwnedChapter(supabase, { ownerId, chapterId }))) return { ok: false, error: CHAPTER_NOT_FOUND };
  const now = new Date().toISOString();
  if (base === undefined) {
    const { error } = await supabase.from('chapters').update({ content, updated_at: now }).eq('id', chapterId);
    if (error) return dbFailure('chapters/save', error, CHAPTER_SAVE_FAILED);
    return { ok: true, chapterId };
  }

  const { data: version, error: versionError } = await supabase.from('chapters')
    .select('updated_at').eq('id', chapterId).maybeSingle();
  if (versionError) return { ok: false, error: CHAPTER_SAVE_FAILED };
  if (!version) return { ok: false, error: CHAPTER_NOT_FOUND };
  let stored: string | null;
  try {
    stored = await readChapterContent(supabase, chapterId);
  } catch {
    return { ok: false, error: CHAPTER_SAVE_FAILED };
  }
  if (stored === null) return { ok: false, error: CHAPTER_NOT_FOUND };
  if (!matchesBase(stored, base)) return saveConflict(stored);

  const updatedAt = (version as { updated_at: string | null }).updated_at;
  const update = supabase.from('chapters').update({ content, updated_at: now }).eq('id', chapterId);
  const { data, error } = await (updatedAt === null ? update.is('updated_at', null) : update.eq('updated_at', updatedAt))
    .select('id').maybeSingle();
  if (error) return dbFailure('chapters/save', error, CHAPTER_SAVE_FAILED);
  if (!data) {
    // Changed between the check and the write.
    let latest: string | null;
    try {
      latest = await readChapterContent(supabase, chapterId);
    } catch {
      return { ok: false, error: CHAPTER_SAVE_FAILED };
    }
    return latest === null ? { ok: false, error: CHAPTER_NOT_FOUND } : saveConflict(latest);
  }
  return { ok: true, chapterId };
}

const publishSchema = z.object({
  priceTier: z.union([z.literal(10), z.literal(30), z.literal(50), z.literal(100), z.null()]),
});

/** CONT-02: free/paid toggle; paid price is always one of PRICE_TIERS, never freeform.
 * A-09 (0077): published_at은 DB 트리거가 정한다 — 첫 발행 시각이며 재발행해도 바뀌지 않는다. */
export async function publishChapter(
  supabase: SupabaseClient,
  input: { ownerId: string; chapterId: string; priceTier: number | null }
): Promise<ChapterMutationResult> {
  const parsed = publishSchema.safeParse({ priceTier: input.priceTier });
  if (!parsed.success) return { ok: false, error: '가격은 10/30/50/100 토큰 중에서 선택해주세요.' };
  const access = await checkWriteAccess(supabase, input.ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await findOwnedChapter(supabase, input))) return { ok: false, error: '회차를 찾을 수 없어요.' };

  const { error } = await supabase
    .from('chapters')
    .update({ is_published: true, price_tier: parsed.data.priceTier })
    .eq('id', input.chapterId);

  // 0070 트리거(0051과 같은 이름): 본인 확인(카카오·구글·번호) 없는 계정은 유료 발행 불가. Phase 25: UI가 문자열 비교 없이
  // 확인 경로를 붙이도록 verificationRequired 신호를 함께 돌려준다.
  if (error?.message?.includes('verification_required_for_paid')) {
    return { ok: false, error: VERIFICATION_REQUIRED_PAID_MESSAGE, verificationRequired: true };
  }
  if (error?.message?.includes('age_rating_required')) {
    return { ok: false, error: AGE_RATING_REQUIRED_MESSAGE, ageRatingRequired: true };
  }
  if (error) return dbFailure('chapters/publish', error, CHAPTER_PUBLISH_FAILED);
  return { ok: true, chapterId: input.chapterId };
}

/** D-22: distinct, explicit action. Never touches `content`. unpublished_at은 DB 트리거(0077)가 찍는다. */
export async function unpublishChapter(
  supabase: SupabaseClient,
  { ownerId, chapterId }: { ownerId: string; chapterId: string }
): Promise<ChapterMutationResult> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await findOwnedChapter(supabase, { ownerId, chapterId }))) return { ok: false, error: '회차를 찾을 수 없어요.' };
  const { error } = await supabase
    .from('chapters')
    .update({ is_published: false })
    .eq('id', chapterId);
  if (error) return dbFailure('chapters/unpublish', error, CHAPTER_UNPUBLISH_FAILED);
  return { ok: true, chapterId };
}

/** 17-07: moves a chapter between 회차 folders of its own work (D-05). Only folder_id changes —
 * publish state, order_index and content are untouched. The 회차 root is stored as null (older rows
 * may carry the root's own id; both count as "at the root" for the no-op check). */
export async function moveChapter(
  supabase: SupabaseClient,
  { ownerId, workId, chapterId, targetFolderId }: { ownerId: string; workId: string; chapterId: string; targetFolderId: string | null }
): Promise<ChapterMutationResult> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await assertWorkOwnership(supabase, { ownerId, workId }))) return { ok: false, error: '작품을 찾을 수 없어요.' };

  const { data: chapter } = await supabase.from('chapters').select('id, folder_id')
    .eq('id', chapterId).eq('work_id', workId).is('deleted_at', null).maybeSingle();
  if (!chapter) return { ok: false, error: MOVE_COPY.chapter_missing };

  const { data: root } = await supabase.from('kb_nodes').select('id')
    .eq('work_id', workId).eq('category', '회차').eq('node_type', 'folder').is('parent_id', null).is('deleted_at', null)
    .maybeSingle();
  const rootId = (root?.id as string | undefined) ?? null;

  if (targetFolderId !== null && targetFolderId !== rootId
      && !(await assertChapterFolder(supabase, { workId, folderId: targetFolderId }))) {
    return { ok: false, error: MOVE_COPY.chapter_only };
  }
  const target = normalizeChapterFolder(targetFolderId, rootId);
  if (target === normalizeChapterFolder(chapter.folder_id as string | null, rootId)) return { ok: true, chapterId };

  const { data, error } = await supabase.from('chapters').update({ folder_id: target })
    .eq('id', chapterId).eq('work_id', workId).is('deleted_at', null).select('id').maybeSingle();
  if (error) return { ok: false, error: MOVE_COPY.failed };
  if (!data) return { ok: false, error: MOVE_COPY.chapter_missing };
  return { ok: true, chapterId };
}

export async function listChapters(supabase: SupabaseClient, { ownerId, workId }: { ownerId: string; workId: string }) {
  if (!(await assertWorkOwnership(supabase, { ownerId, workId }))) return [];
  const { data, error } = await supabase
    .from('chapters')
    .select('id, title, order_index, is_published, price_tier, folder_id')
    .eq('work_id', workId)
    .is('deleted_at', null)
    .order('order_index', { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** 06 BUG-02: 발행 취소 창에 보여 줄 소장 독자 수. 확인하지 못하면 null(0명으로 단정하지 않는다). */
export async function countChapterHolders(supabase: SupabaseClient, { chapterId }: { chapterId: string }): Promise<number | null> {
  const { data, error } = await supabase.rpc('count_chapter_holders', { p_chapter_id: chapterId });
  return error || typeof data !== 'number' ? null : data;
}

/** D-17: full-list resequence in one transaction. reorder_chapters (Plan 02-01) does
 * NOT check ownership itself — it trusts p_work_id — so ownership MUST be verified
 * here, before the RPC call, exactly mirroring the reasoning in 02-01's migration note. */
export async function reorderChapters(
  supabase: SupabaseClient,
  { ownerId, workId, orderedIds }: { ownerId: string; workId: string; orderedIds: string[] }
): Promise<ChapterMutationResult> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  if (!(await assertWorkOwnership(supabase, { ownerId, workId }))) {
    return { ok: false, error: '작품을 찾을 수 없어요.' };
  }
  const { error } = await supabase.rpc('reorder_chapters', {
    p_work_id: workId,
    p_ordered_ids: orderedIds,
  });
  if (error) return dbFailure('chapters/reorder', error, CHAPTER_REORDER_FAILED);
  return { ok: true };
}

export interface PublicChapter {
  id: string;
  workId: string;
  title: string;
  orderIndex: number;
  priceTier: number | null;
  viewCount: number;
  content: string | null;
  locked: boolean;
  /** Explicit reader state; 'blinded' must never be rendered as a purchase prompt. */
  accessState: ReaderAccessState;
  entitled: boolean;
  blindScope: 'work' | 'chapter' | null;
  /** Public blind reason only (no internal notes). */
  blindReason: string | null;
  /** 06 BUG-02: no longer public; only the reader who owns it still sees it. */
  hidden?: boolean;
}

/** Metadata stays public; the DB authorizes every content read. The body RPC is only called
 * for a 'readable' state, so a blinded chapter never returns its body to the viewer even for
 * its owner (owner correction goes through the studio path). */
export async function getPublicChapter(
  supabase: SupabaseClient,
  { chapterId }: { chapterId: string }
): Promise<PublicChapter | null> {
  const { data, error } = await supabase
    .from('chapters')
    .select('id, work_id, title, order_index, price_tier, view_count')
    .eq('id', chapterId)
    .eq('is_published', true)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return getRetainedChapter(supabase, chapterId);
  const access = await getChapterAccessState(supabase, { workId: data.work_id, chapterId });
  const content = access.state === 'readable' ? await readChapterContent(supabase, chapterId) : null;
  const locked = content === null;
  return {
    id: data.id, workId: data.work_id, title: data.title, orderIndex: data.order_index,
    priceTier: data.price_tier, viewCount: data.view_count,
    content,
    locked,
    accessState: locked && access.state === 'readable' ? 'unavailable' : access.state,
    entitled: access.entitled,
    blindScope: access.blindScope,
    blindReason: access.blindReason,
  };
}

/** 06 BUG-02: an unpublished or deleted chapter the signed-in reader still owns, else null. */
async function getRetainedChapter(supabase: SupabaseClient, chapterId: string): Promise<PublicChapter | null> {
  const [row] = await listRetainedChapters(supabase, { chapterId });
  if (!row) return null;
  const access = await getChapterAccessState(supabase, { workId: row.workId, chapterId });
  const content = access.state === 'readable' ? await readChapterContent(supabase, chapterId) : null;
  return {
    id: row.chapterId, workId: row.workId, title: row.title, orderIndex: row.orderIndex,
    priceTier: row.priceTier, viewCount: row.viewCount,
    content, locked: content === null,
    accessState: content === null && access.state === 'readable' ? 'unavailable' : access.state,
    entitled: access.entitled, blindScope: access.blindScope, blindReason: access.blindReason,
    hidden: true,
  };
}

export interface PublicChapterListItem {
  id: string;
  title: string;
  orderIndex: number;
  priceTier: number | null;
  locked: boolean;
  /** D-14: blinded rows stay in order with state 'blinded' (never renumbered or hidden). */
  state: Exclude<ReaderAccessState, 'unavailable'>;
  blinded: boolean;
  entitled: boolean;
  blindReason: string | null;
  /** 06 BUG-02: no longer public; listed only for the reader who owns it. */
  hidden?: boolean;
}

interface ChapterAccessRow {
  chapter_id: string;
  allowed: boolean;
  entitled?: boolean;
  blinded?: boolean;
  blind_reason?: string | null;
}

/** TOC (D-12) + 회차 tab (D-07) source. Never selects `content`. */
export async function listPublicChapters(
  supabase: SupabaseClient,
  { workId }: { workId: string }
): Promise<PublicChapterListItem[]> {
  const { data, error } = await supabase
    .from('chapters')
    .select('id, title, order_index, price_tier')
    .eq('work_id', workId)
    .eq('is_published', true)
    .is('deleted_at', null)
    .order('order_index', { ascending: true });
  if (error) throw new Error(error.message);
  const [{ data: access, error: accessError }, retained] = await Promise.all([
    supabase.rpc('list_chapter_access', { p_work_id: workId }),
    listRetainedChapters(supabase, { workId }),
  ]);
  if (accessError) throw new Error(accessError.message);
  const byId = new Map(((access as ChapterAccessRow[] | null) ?? []).map(row => [row.chapter_id, row]));
  const publicItems = (data ?? []).map((row): PublicChapterListItem => {
    const entry = byId.get(row.id);
    const blinded = entry?.blinded === true;
    const allowed = !blinded && entry?.allowed === true;
    return {
      id: row.id, title: row.title, orderIndex: row.order_index,
      priceTier: row.price_tier, locked: !allowed,
      state: blinded ? 'blinded' : allowed ? 'readable' : 'purchase_required',
      blinded,
      entitled: entry?.entitled === true,
      blindReason: blinded ? entry?.blind_reason ?? null : null,
    };
  });
  if (retained.length === 0) return publicItems;
  const publicIds = new Set(publicItems.map((item) => item.id));
  const hiddenItems = retained.filter((row) => !publicIds.has(row.chapterId)).map((row): PublicChapterListItem => ({
    id: row.chapterId, title: row.title, orderIndex: row.orderIndex, priceTier: row.priceTier,
    locked: row.blinded, state: row.blinded ? 'blinded' : 'readable', blinded: row.blinded,
    entitled: true, blindReason: row.blindReason, hidden: true,
  }));
  return [...publicItems, ...hiddenItems].sort((a, b) => a.orderIndex - b.orderIndex);
}
