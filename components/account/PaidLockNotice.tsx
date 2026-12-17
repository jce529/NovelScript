'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { PAID_LOCK_COPY } from '@/lib/studio/derive-publish-toolbar';

export const PAID_LOCK_NOTICE_ID = 'paid-lock-notice';

/**
 * Phase 25 (D-07·D-13, UI-SPEC 4): one line under the publish toggle for unverified writers, with a
 * link to the account section that returns to this chapter after linking. With unsaved changes the
 * link is held back (same tab, the draft would be lost).
 */
export function PaidLockNotice({ href, hasUnsavedChanges }: { href: string; hasUnsavedChanges: boolean }) {
  return (
    <p id={PAID_LOCK_NOTICE_ID} className="w-full text-xs text-muted-foreground">
      {PAID_LOCK_COPY.notice} ·{' '}
      <Link
        href={href}
        className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
        onClick={(event) => {
          if (!hasUnsavedChanges) return;
          event.preventDefault();
          toast(PAID_LOCK_COPY.unsaved);
        }}
      >
        {PAID_LOCK_COPY.link}
      </Link>
    </p>
  );
}
