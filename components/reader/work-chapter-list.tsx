'use client';

import { useState } from 'react';
import { PINNED_PAGER_CLASS } from '@/components/layout/pinned-pager';
import { ChapterPurchaseEntry } from '@/components/reader/chapter-purchase-entry';
import { TocBadge } from '@/components/reader/toc-sheet';
import { paginateChapters } from '@/lib/reader/work-detail';
import type { PublicChapterListItem } from '@/lib/chapters/actions';

/**
 * Right-hand price tag for rows that need no purchase (2026-12-22 user decision): free rows say
 * 무료, a paid row the reader owns says 소장, and any other readable paid row (author/admin view)
 * shows its price. Unpurchased rows keep the "N 토큰으로 소장" button; blinded rows show nothing.
 */
export function chapterPriceTagLabel(chapter: Pick<PublicChapterListItem, 'state' | 'priceTier' | 'entitled'>): string | null {
  if (chapter.state !== 'readable') return null;
  const paid = typeof chapter.priceTier === 'number' && chapter.priceTier > 0;
  if (!paid) return '무료';
  return chapter.entitled ? '소장' : `${chapter.priceTier}토큰`;
}

function ChapterPriceTag({ chapter }: { chapter: PublicChapterListItem }) {
  const label = chapterPriceTagLabel(chapter);
  if (!label) return null;
  return <span className="shrink-0 px-1 text-xs text-muted-foreground" data-part="chapter-price">{label}</span>;
}

/**
 * 10 chapters per page, 5-page button groups, page-number input. Keeps original chapter numbers.
 * 이전/다음 move one page; the button group follows the current page (2026-12-22 user decision).
 */
export function WorkChapterList({ workId, chapters }: { workId: string; chapters: PublicChapterListItem[] }) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const view = paginateChapters(chapters, page);

  if (view.empty) {
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-center">
        <h3 className="text-xl font-semibold">아직 공개된 회차가 없어요</h3>
        <p className="text-muted-foreground">작가가 회차를 준비하고 있어요.</p>
      </div>
    );
  }

  const go = (next: number) => { setPage(next); setDraft(''); };
  const submitDraft = (event: React.FormEvent) => {
    event.preventDefault();
    if (draft.trim() === '') return; // an empty submit keeps the current page
    const n = Number(draft);
    if (Number.isInteger(n)) go(n);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border">
        {view.items.map((chapter) => (
          <li key={chapter.id} id={`chapter-${chapter.id}`} className="flex flex-wrap items-center justify-between gap-2">
            <a href={`/works/${workId}/chapters/${chapter.id}`} className="flex h-11 min-w-0 flex-1 items-center gap-2 px-1 text-sm">
              <span>{chapter.orderIndex + 1}화 {chapter.title}</span>
              <TocBadge chapter={chapter} />
            </a>
            {chapter.state === 'purchase_required' ? (
              <ChapterPurchaseEntry chapterId={chapter.id} priceTier={chapter.priceTier} source="work-detail" compact />
            ) : (
              <ChapterPriceTag chapter={chapter} />
            )}
          </li>
        ))}
      </ul>
      {view.pageCount > 1 && (
        <nav aria-label="회차 페이지" data-pinned-pager
          className={`${PINNED_PAGER_CLASS} flex flex-col items-center gap-2 text-sm sm:grid sm:grid-cols-[1fr_auto_1fr]`}>
          <span aria-hidden className="hidden sm:block" />
          <div className="flex items-center justify-center gap-1">
          <button type="button" aria-label="이전 페이지" disabled={view.page <= 1}
            onClick={() => go(view.page - 1)} className="h-8 rounded-lg px-2 hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent">이전</button>
          {view.buttons.map((n) => (
            <button key={n} type="button" aria-current={n === view.page ? 'page' : undefined}
              onClick={() => go(n)}
              className={`h-8 min-w-8 rounded-lg px-2 ${n === view.page ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>{n}</button>
          ))}
          <button type="button" aria-label="다음 페이지" disabled={view.page >= view.pageCount}
            onClick={() => go(view.page + 1)} className="h-8 rounded-lg px-2 hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent">다음</button>
          </div>
          <form onSubmit={submitDraft} className="flex items-center gap-1 sm:justify-end">
            <input aria-label="페이지 번호" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)}
              placeholder={`${view.page}/${view.pageCount}`} className="h-8 w-16 rounded-lg border border-border bg-background px-2 text-center" />
            <button type="submit" className="h-8 rounded-lg px-2 hover:bg-muted">이동</button>
          </form>
        </nav>
      )}
    </div>
  );
}
