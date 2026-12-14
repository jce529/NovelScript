import { z } from 'zod';
import { hashContent } from '@/lib/proposals/hash';
import type { SaveBase } from '@/lib/studio/editor-session';

/**
 * BUG-06 (Phase 14 5.14): server half of the editor's stale-save guard. Server-only (node:crypto);
 * the client sends a `SaveBase` and never hashes anything itself.
 */

export const SAVE_CONFLICT_ERROR = '다른 곳에서 본문이 바뀌었어요.';
export const INVALID_SAVE_BASE = '저장 기준이 올바르지 않아요. 새로고침 후 다시 시도해주세요.';

const saveBaseSchema = z.union([
  z.object({ content: z.string() }).strict(),
  z.object({ hash: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
]);

/** Server Action input is untrusted: only the two documented shapes pass. */
export function parseSaveBase(raw: unknown): SaveBase | null {
  const parsed = saveBaseSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function baseHashOf(base: SaveBase): string {
  return 'hash' in base ? base.hash : hashContent(base.content);
}

export interface SaveConflict {
  ok: false;
  conflict: true;
  currentHash: string;
  error: string;
}

export function saveConflict(currentContent: string): SaveConflict {
  return { ok: false, conflict: true, currentHash: hashContent(currentContent), error: SAVE_CONFLICT_ERROR };
}

/** True when the stored body still is the one the editor started from. */
export function matchesBase(storedContent: string, base: SaveBase): boolean {
  return hashContent(storedContent) === baseHashOf(base);
}
