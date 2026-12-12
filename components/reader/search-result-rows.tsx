import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  authorHref,
  authorInitial,
  buildTagHref,
  readThroughBadge,
  splitHighlight,
  workHref,
  workMetaLine,
} from '@/lib/search/presentation';
import type { SearchAuthorHit, SearchTagHit, SearchWork } from '@/lib/search/queries';

/** Presentational only (no hooks) so server and client components can both render it. */

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Marks the matched span with <mark>; text is rendered as React text, never as HTML. */
export function Highlight({ text, term }: { text: string; term: string }) {
  return (
    <>
      {splitHighlight(text, term).map((seg, i) =>
        seg.match ? (
          <mark key={i} className="rounded-sm bg-primary/20 px-0.5 text-foreground">{seg.text}</mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function SearchWorkRow({
  work, term, index, readThroughRate,
}: {
  work: SearchWork; term: string; index: number;
  /** Phase 26 metric; the 0058 search RPC returns none, so this is normally undefined (Badge hidden). */
  readThroughRate?: number | null;
}) {
  const badge = readThroughBadge(readThroughRate);
  const tags = work.tags.slice(0, 3);
  return (
    <li>
      <Link
        href={workHref(work.id)}
        data-work-row-index={index}
        className={`flex min-h-11 gap-3 rounded-lg border border-border bg-secondary p-2 hover:bg-muted ${FOCUS_RING}`}
      >
        <div className="aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-md bg-muted md:w-[60px]">
          {work.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={work.coverImageUrl} alt={`${work.title} 표지`} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[11px] text-muted-foreground">표지 없음</div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="line-clamp-2 text-sm font-semibold text-foreground">
            <Highlight text={work.title} term={term} />
          </h3>
          <p className="text-xs text-muted-foreground">{workMetaLine(work)}</p>
          {tags.length > 0 && (
            <p className="truncate text-[11px] text-muted-foreground">
              {tags.map((t, i) => (
                <span key={t}>{i > 0 ? ' ' : ''}#<Highlight text={t} term={term} /></span>
              ))}
            </p>
          )}
          {badge && <Badge variant="secondary" className="mt-1">{badge}</Badge>}
        </div>
      </Link>
    </li>
  );
}

export function SearchTagChip({ tag, term }: { tag: SearchTagHit; term: string }) {
  return (
    <li>
      <Link
        href={buildTagHref(tag.tag)}
        aria-label={`#${tag.tag}, 작품 ${tag.workCount}편`}
        className={`inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-secondary px-4 text-sm hover:bg-muted ${FOCUS_RING}`}
      >
        <span>#<Highlight text={tag.tag} term={term} /></span>
        <span className="text-xs text-muted-foreground">{tag.workCount}편</span>
      </Link>
    </li>
  );
}

export function SearchAuthorRow({ author, term }: { author: SearchAuthorHit; term: string }) {
  return (
    <li>
      <Link
        href={authorHref(author.authorId)}
        aria-label={`${author.penName} 작가 페이지, 작품 ${author.workCount}편`}
        className={`flex min-h-11 items-center gap-3 rounded-lg border border-border bg-secondary p-2 hover:bg-muted ${FOCUS_RING}`}
      >
        <div
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/60 to-primary text-sm font-semibold text-primary-foreground"
        >
          {authorInitial(author.penName)}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold text-foreground"><Highlight text={author.penName} term={term} /></span>
          <span className="text-xs text-muted-foreground">작품 {author.workCount}편</span>
        </div>
        <span aria-hidden className="shrink-0 text-xs text-primary">작가 페이지 ›</span>
      </Link>
    </li>
  );
}
