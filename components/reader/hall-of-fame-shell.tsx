import Link from 'next/link';
import { Award } from 'lucide-react';

export const HALL_OF_FAME_COPY = {
  title: '명예의 전당',
  description: '독자 리뷰에서 뽑은 우수 리뷰를 모아 보여줄 곳이에요.',
  shellTitle: '명예의 전당을 준비하고 있어요',
  shellBody:
    '리뷰가 모이면 우수 리뷰를 여기에서 소개할게요. 지금은 랭킹에서 인기 작품을 만나 보세요.',
  cta: '랭킹 보기',
  ctaHref: '/ranking',
} as const;

/** D-12: 준비 안내 셸. 리뷰 카드·검색 칩 없음. */
export function HallOfFameShell() {
  return (
    <div
      data-slot="hall-of-fame-shell"
      className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-center"
    >
      <Award aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="text-lg leading-[1.2] font-semibold text-foreground">
        {HALL_OF_FAME_COPY.shellTitle}
      </p>
      <p className="text-sm leading-[1.5] font-normal text-muted-foreground">
        {HALL_OF_FAME_COPY.shellBody}
      </p>
      <Link
        href={HALL_OF_FAME_COPY.ctaHref}
        className="mt-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-background px-4 py-2 text-sm leading-[1.5] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        {HALL_OF_FAME_COPY.cta}
      </Link>
    </div>
  );
}
