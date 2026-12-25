import type { SupabaseClient } from '@supabase/supabase-js';

/** 미리보기에 보여 줄 글자 수(2026-12-25 사용자 결정: 400자쯤). */
export const PREVIEW_TARGET_CHARS = 400;
/** 문장 끝을 찾아 이만큼까지는 짧거나 길어져도 된다. */
const PREVIEW_MIN_CHARS = 300;
const PREVIEW_MAX_CHARS = 460;

export interface FirstChapterPreview {
  chapterId: string;
  title: string;
  /** 목차와 같은 회차 번호 */
  number: number;
  paragraphs: string[];
  /** 뒤에 이어지는 본문이 더 있는지 */
  truncated: boolean;
}

/** 문장 부호와 바로 뒤의 닫는 따옴표·괄호까지. 그 뒤가 공백이거나 글의 끝이어야 문장이 끝난 것이다. */
const SENTENCE_END = /[.!?…。！？]+["'”’」』)\]]*(?=\s|$)/gu;

/**
 * 본문 앞부분을 400자쯤에서 자른다. 문장 끝 → 줄 끝 → 단어 끝 순으로 찾고, 문장 중간에서 끊으면 말줄임표를 붙인다.
 * `hasMore`는 `text` 뒤에 본문이 더 있다는 뜻이다(DB가 앞 600자까지만 준다).
 */
export function cutPreview(text: string, hasMore: boolean): { text: string; truncated: boolean } {
  const body = text.replace(/\r\n?/g, '\n').trim();
  const chars = Array.from(body);
  if (!hasMore && chars.length <= PREVIEW_MAX_CHARS) return { text: body, truncated: false };

  // 문장 끝인지 보려면 다음 글자가 필요해 한 글자 더 본다(그 글자로 끝나는 후보는 길이에서 빠진다).
  const windowText = chars.slice(0, PREVIEW_MAX_CHARS + 1).join('');
  const length = (value: string) => Array.from(value).length;
  let best: string | null = null;
  for (const match of windowText.matchAll(SENTENCE_END)) {
    const candidate = windowText.slice(0, match.index + match[0].length);
    const size = length(candidate);
    if (size < PREVIEW_MIN_CHARS || size > PREVIEW_MAX_CHARS) continue;
    if (best === null || Math.abs(size - PREVIEW_TARGET_CHARS) < Math.abs(length(best) - PREVIEW_TARGET_CHARS)) best = candidate;
  }
  if (best !== null) return { text: best, truncated: true };

  const target = chars.slice(0, PREVIEW_TARGET_CHARS + 1).join('');
  const lineEnd = target.lastIndexOf('\n');
  if (lineEnd > 0 && length(target.slice(0, lineEnd)) >= PREVIEW_MIN_CHARS) {
    return { text: target.slice(0, lineEnd).trimEnd(), truncated: true };
  }
  const wordEnd = target.search(/\s\S*$/u);
  const words = wordEnd > 0 ? target.slice(0, wordEnd).trimEnd() : chars.slice(0, PREVIEW_TARGET_CHARS).join('');
  return { text: `${words}…`, truncated: true };
}

interface PreviewRow {
  chapter_id: string;
  title: string;
  order_index: number;
  excerpt: string;
  truncated: boolean;
}

/**
 * 첫 화가 무료이고 공개 중일 때만 앞부분을 돌려준다. 판정은 DB 함수(0085)가 하고, 이 함수는 본문 전체를 읽지 않는다.
 * 조회수와 읽기 진도는 건드리지 않는다. 불러오지 못하면 작품 화면은 미리보기 없이 그대로 보여 준다.
 */
export async function getFirstChapterPreview(supabase: SupabaseClient, workId: string): Promise<FirstChapterPreview | null> {
  let row: PreviewRow | undefined;
  try {
    const { data, error } = await supabase.rpc('get_first_chapter_preview', { p_work_id: workId });
    if (error) return null;
    row = (data as PreviewRow[] | null)?.[0];
  } catch {
    return null;
  }
  if (!row) return null;
  const cut = cutPreview(row.excerpt, row.truncated);
  const paragraphs = cut.text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (paragraphs.length === 0) return null;
  return { chapterId: row.chapter_id, title: row.title, number: row.order_index + 1, paragraphs, truncated: cut.truncated };
}
