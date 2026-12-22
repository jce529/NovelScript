'use client';

import { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import type { SuspensionNotice } from '@/lib/moderation/user-actions';

/*
 * Phase 29 O4 (2026-12-22 user decision, mockup "안 B"): an account suspension is shown once per
 * sanction as a centered dialog, then stays reachable from a header chip until it ends. Mounted
 * by AccountNotices (root layout); the chip lives in the site header, so the two talk through a
 * window event. "Seen" is remembered per device in localStorage (the DB acknowledgement table is
 * warning-only by design).
 */

export const SUSPENSION_TITLE = '계정 이용이 제한됐어요';
export const SUSPENSION_CHIP_LABEL = '이용 제한 중';
export const SUSPENSION_KEEPS = '기존 작품과 구매한 회차, 토큰 잔액은 그대로 볼 수 있어요.';
const STATE_EVENT = 'ns:suspension-state';
const OPEN_EVENT = 'ns:suspension-open';
const SEEN_PREFIX = 'ns:suspension-seen:';

declare global {
  interface Window { __nsSuspension?: SuspensionNotice | null }
}

const formatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

/** `2026. 12. 29. 오후 3:00까지 …` for a timed suspension, `운영팀이 해제할 때까지 …` when permanent. */
export function suspensionPeriodLine(notice: Pick<SuspensionNotice, 'permanent' | 'sanctionedUntil'>): string {
  const until = !notice.permanent && notice.sanctionedUntil ? `${formatter.format(new Date(notice.sanctionedUntil))}까지` : '운영팀이 해제할 때까지';
  return `${until} 글쓰기·좋아요·구매·댓글·구독을 할 수 없어요.`;
}

/** Still in force at `nowMs`? A timed suspension ends at sanctionedUntil (the DB uses now() the same way). */
export function suspensionActive(notice: SuspensionNotice | null | undefined, nowMs: number): boolean {
  if (!notice) return false;
  if (notice.permanent || !notice.sanctionedUntil) return true;
  return new Date(notice.sanctionedUntil).getTime() > nowMs;
}

function seenKey(notice: SuspensionNotice): string {
  return `${SEEN_PREFIX}${notice.sanctionId ?? notice.sanctionedUntil ?? 'permanent'}`;
}

function readSeen(key: string): boolean {
  try { return window.localStorage.getItem(key) === '1'; } catch { return false; }
}

function markSeen(key: string) {
  try { window.localStorage.setItem(key, '1'); } catch { /* private mode: the dialog may show again */ }
}

/** Dialog part, rendered by AccountNotices with the loaded notice (null clears the chip). */
export function SuspensionDialog({ notice }: { notice: SuspensionNotice | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const active = suspensionActive(notice, Date.now()) ? notice : null;
    window.__nsSuspension = active;
    window.dispatchEvent(new Event(STATE_EVENT));
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    // First sight of this sanction opens the dialog the same way the header chip does.
    if (active && !readSeen(seenKey(active))) window.dispatchEvent(new Event(OPEN_EVENT));
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, [notice]);

  if (!notice) return null;

  const close = () => {
    markSeen(seenKey(notice));
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent showCloseButton={false} className="flex flex-col gap-4 sm:max-w-[440px]" data-slot="suspension-dialog">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10" aria-hidden>
            <Ban className="size-6 text-destructive" />
          </span>
          <DialogTitle className="text-lg">{SUSPENSION_TITLE}</DialogTitle>
          <DialogDescription className="text-sm text-foreground/80">{suspensionPeriodLine(notice)}</DialogDescription>
        </div>
        {notice.publicReason ? (
          <div className="flex flex-col gap-1 rounded-lg bg-muted px-3.5 py-3">
            <span className="text-xs font-semibold text-muted-foreground">제한 사유</span>
            <p className="text-sm whitespace-pre-wrap break-words">{notice.publicReason}</p>
          </div>
        ) : null}
        <p className="text-center text-xs text-muted-foreground">{SUSPENSION_KEEPS}</p>
        <DialogFooter>
          <Button type="button" className="min-h-11 w-full" onClick={close}>확인</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Header chip: visible while a suspension is active, reopens the dialog. */
export function SuspensionHeaderChip() {
  const [notice, setNotice] = useState<SuspensionNotice | null>(null);

  useEffect(() => {
    const sync = () => setNotice(window.__nsSuspension ?? null);
    sync();
    window.addEventListener(STATE_EVENT, sync);
    return () => window.removeEventListener(STATE_EVENT, sync);
  }, []);

  // Hide when a timed suspension ends while the page stays open.
  useEffect(() => {
    if (!notice || notice.permanent || !notice.sanctionedUntil) return;
    const ms = new Date(notice.sanctionedUntil).getTime() - Date.now();
    const timer = window.setTimeout(() => setNotice(null), Math.min(Math.max(ms, 0), 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  return (
    <button
      type="button"
      data-slot="suspension-chip"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      aria-label={SUSPENSION_CHIP_LABEL}
      // Icon-only below sm so the 375px header keeps its width; the label shows from sm up.
      className="inline-flex size-8 shrink-0 items-center justify-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/10 text-xs font-semibold text-destructive sm:h-8 sm:w-auto sm:px-3"
    >
      <Ban className="size-3.5" aria-hidden />
      <span className="sr-only sm:not-sr-only">{SUSPENSION_CHIP_LABEL}</span>
    </button>
  );
}
