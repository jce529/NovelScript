/**
 * A-15: turns a Supabase/Postgres error into a result that is safe to show.
 * The raw text never leaves the server: callers get fixed Korean copy, and the log keeps the
 * code and message only. `details`/`hint` are never logged because they can quote the row
 * (manuscript text, pen names).
 */
import {
  isWriteAccessDbError, WRITE_FORBIDDEN_MESSAGE, WRITE_SUSPENDED_MESSAGE, type WriteDenialCode,
} from '../auth/write-access';

export interface DbErrorLike { code?: string | null; message?: string | null }

export const INPUT_TOO_LONG_MESSAGE = '입력한 내용이 너무 길어요. 줄여서 다시 시도해 주세요.';

/** 22001: longer than the column. 54000: too long for an index (names). */
const TOO_LONG_CODES = new Set(['22001', '54000']);

/** Class 22 (data exception) messages quote the rejected input, so quoted parts are dropped. */
function loggableMessage(error: DbErrorLike): string {
  const message = error.message ?? '';
  return (error.code?.startsWith('22') ? message.replace(/"[\s\S]*"/g, '"…"') : message).slice(0, 300);
}

export function logDbError(scope: string, error: DbErrorLike | null | undefined): void {
  if (!error) return;
  console.error(`[${scope}] db error`, { code: error.code ?? null, message: loggableMessage(error) });
}

/** Known causes shared by every write; anything else becomes `fallback`. */
export function dbFailure(
  scope: string, error: DbErrorLike | null | undefined, fallback: string,
): { ok: false; error: string; code?: WriteDenialCode } {
  logDbError(scope, error);
  if (isWriteAccessDbError(error?.message)) {
    return { ok: false, error: WRITE_SUSPENDED_MESSAGE, code: 'write_suspended' };
  }
  // RLS or grant refusal, e.g. the session expired or the account changed after the pre-check.
  if (error?.code === '42501') return { ok: false, error: WRITE_FORBIDDEN_MESSAGE, code: 'write_forbidden' };
  if (error?.code && TOO_LONG_CODES.has(error.code)) return { ok: false, error: INPUT_TOO_LONG_MESSAGE };
  return { ok: false, error: fallback };
}
