import Link from 'next/link';
import type { FirstChapterPreview as Preview } from '@/lib/reader/first-chapter-preview';
import { cn } from '@/lib/utils';

/** 작품 소개 아래의 첫 화 미리보기 (시안 2026-12-25-genre-tag-preview/prev.html). */
export function FirstChapterPreview({ workId, preview }: { workId: string; preview: Preview }) {
  return (
    <section aria-labelledby="first-chapter-preview" data-slot="first-chapter-preview" className="flex flex-col gap-3 border-t border-border pt-4">
      <div>
        <h2 id="first-chapter-preview" className="text-base leading-[1.5] font-semibold">첫 화 미리보기</h2>
        <p className="text-xs leading-[1.5] text-muted-foreground">{`${preview.number}화. ${preview.title}`}</p>
      </div>
      <div className="relative flex flex-col gap-3.5 text-base leading-[1.85]">
        {preview.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        {/* 뒤에 글이 이어진다는 표시. 마지막 줄도 읽을 수 있게 옅게만 덮는다. */}
        {preview.truncated && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-background/80 to-transparent" />
        )}
      </div>
      <Link
        href={`/works/${workId}/chapters/${preview.chapterId}`}
        className={cn(
          'flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 motion-reduce:transition-none',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
      >
        {`${preview.number}화 전체 보기`}
      </Link>
    </section>
  );
}
