'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { InboxKind, InboxWork, ProposalFilter } from '@/lib/proposals/queries';
import { countBadgeText, inboxHref } from './inbox-model';

const ALL_WORKS = 'all';
const ALL_WORKS_LABEL = '모든 작품';

/**
 * Work filter of the global inbox. A dropdown, not buttons: the number of works is unbounded, so
 * a button per work would keep growing the filter area. The URL stays the only state.
 */
export function InboxWorkSelect({ works, workId, filter, kind }: {
  works: InboxWork[]; workId: string | null; filter: ProposalFilter; kind: InboxKind;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const titleOf = (id: string | null) => works.find((w) => w.id === id)?.title ?? ALL_WORKS_LABEL;

  function select(next: string | null) {
    const nextWorkId = !next || next === ALL_WORKS ? null : next;
    if (nextWorkId === workId) return;
    startTransition(() => router.push(inboxHref({ status: filter, kind, workId: nextWorkId })));
  }

  return (
    <Select value={workId ?? ALL_WORKS} onValueChange={select}>
      <SelectTrigger
        aria-label="작품"
        aria-busy={pending}
        className="w-full min-w-0 px-4 text-sm font-semibold data-[size=default]:h-11 aria-busy:opacity-60"
      >
        <SelectValue>{(value: string) => <span className="min-w-0 truncate">{titleOf(value)}</span>}</SelectValue>
      </SelectTrigger>
      <SelectContent className="max-h-[min(20rem,var(--available-height))]">
        <SelectItem value={ALL_WORKS} className="min-h-11 px-4">{ALL_WORKS_LABEL}</SelectItem>
        {works.map((w) => (
          <SelectItem key={w.id} value={w.id} className="min-h-11 px-4">
            <span className="min-w-0 whitespace-normal break-words">{w.title}</span>
            {w.pendingCount > 0 && <span className="ml-auto shrink-0 text-xs text-muted-foreground">대기 {countBadgeText(w.pendingCount)}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
