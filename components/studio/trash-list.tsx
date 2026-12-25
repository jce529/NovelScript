'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { restoreChapterAction, restoreWorkAction } from '@/app/studio/trash/actions';
import { trashMeta, trashTitle, type TrashItem } from '@/lib/works/trash-view';
import { cn } from '@/lib/utils';

const itemKey = (item: TrashItem) => item.chapterId ?? item.workId;
const URGENT_DAYS = 3;

/** 되살린 줄은 결과를 알 수 있게 이 화면을 떠날 때까지 남겨 둔다. */
export function TrashList({ items: initialItems }: { items: TrashItem[] }) {
  const [items] = useState(initialItems);
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  async function restore(item: TrashItem) {
    const key = itemKey(item);
    setPendingKey(key);
    try {
      const result = item.chapterId
        ? await restoreChapterAction(item.workId, item.chapterId)
        : await restoreWorkAction(item.workId);
      if (result.ok) setRestored((current) => new Set(current).add(key));
      else toast.error(result.error);
    } catch {
      toast.error('되살리지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <ul className="overflow-hidden rounded-xl border bg-card">
      {items.map((item) => {
        const key = itemKey(item);
        const title = trashTitle(item);
        return (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 last:border-b-0">
            <div className="min-w-0 flex-[1_1_14rem]">
              <p className="text-[15px] font-bold [overflow-wrap:anywhere]">{title}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{trashMeta(item)}</p>
            </div>
            <div className="ml-auto flex items-center gap-4">
              {restored.has(key) ? (
                <p role="status" className="flex min-h-11 items-center text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  되살렸어요 · 비공개
                </p>
              ) : (
                <>
                  <span className={cn('text-[13px] font-semibold whitespace-nowrap',
                    item.daysLeft <= URGENT_DAYS ? 'text-destructive' : 'text-muted-foreground')}>
                    {item.daysLeft}일 남음
                  </span>
                  <Button type="button" variant="outline" className="min-h-11 px-4 font-semibold"
                    aria-label={`${title} 되살리기`} disabled={pendingKey !== null} onClick={() => void restore(item)}>
                    되살리기
                  </Button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
