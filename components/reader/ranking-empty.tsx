import Link from 'next/link';
import { Sparkles, TriangleAlert, Trophy } from 'lucide-react';
import type { NormalizedRankingParams } from '@/lib/reader/ranking';

export type RankingEmptyVariant =
  | 'snapshot-missing'
  | 'filtered'
  | 'rookie'
  | 'completed'
  | 'error';

export const RANKING_EMPTY_COPY = {
  'snapshot-missing': {
    title: '아직 집계된 순위가 없어요',
    body: '순위는 매주 월요일에 집계돼요. 조금만 기다려 주세요.',
    cta: null,
  },
  filtered: {
    title: '조건에 맞는 작품이 없어요',
    body: '장르·태그나 연재 조건을 바꿔 보세요.',
    cta: '필터 초기화',
  },
  rookie: {
    title: '순위에 오른 신작이 아직 없어요',
    body: '10화 이상 연재한 신작이 올라오면 여기에 나타나요.',
    cta: '주간 랭킹 보기',
  },
  completed: {
    title: '순위에 오른 완결작이 아직 없어요',
    body: '완결 처리된 작품이 순위 기준을 채우면 여기에 나타나요.',
    cta: '주간 랭킹 보기',
  },
  error: {
    title: '순위를 불러오지 못했어요',
    body: '잠시 후 다시 시도해 주세요.',
    cta: '다시 불러오기',
  },
} as const;

/**
 * UI-SPEC §7 판별 규칙.
 * 필터 없음(장르·태그 없음 + 연재 기본) -> rookie/completed는 자기 서브 행 안내가 우선, 그 외 스냅샷 없음.
 * 필터가 하나라도 있으면 필터 결과 0건.
 */
export function resolveRankingEmptyVariant(
  params: Pick<NormalizedRankingParams, 'sub' | 'genres' | 'tags' | 'status'>,
): RankingEmptyVariant {
  const statusFilter = params.sub !== 'completed' && params.status !== 'all';
  const hasFilter = params.genres.length > 0 || params.tags.length > 0 || statusFilter;
  if (hasFilter) return 'filtered';
  if (params.sub === 'rookie') return 'rookie';
  if (params.sub === 'completed') return 'completed';
  return 'snapshot-missing';
}

const ctaClass =
  'mt-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-background px-4 py-2 text-sm leading-[1.5] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none';

/** 태그는 모두 달려 있어야 나오므로, 태그를 골라 0건이면 태그를 빼 보라고 알려 준다. */
export const RANKING_EMPTY_TAGGED_BODY = '태그를 하나 빼 보세요.';

export interface RankingEmptyProps {
  variant: RankingEmptyVariant;
  /** error 재시도 링크(현재 URL) */
  retryHref?: string;
  /** `filtered`에서 태그를 골랐는지 */
  tagged?: boolean;
}

function VariantIcon({ variant }: { variant: RankingEmptyVariant }) {
  const cls = 'size-6 text-muted-foreground';
  if (variant === 'rookie') return <Sparkles aria-hidden="true" className={cls} />;
  if (variant === 'error') return <TriangleAlert aria-hidden="true" className={cls} />;
  return <Trophy aria-hidden="true" className={cls} />;
}

/**
 * 빈 상태 안내. `filtered`는 WorkGrid의 resetHref 버튼이 CTA를 맡으므로 아이콘·카피만 그린다.
 * `error`는 role=alert 카드를 단독으로 그린다.
 */
export function RankingEmpty({ variant, retryHref, tagged = false }: RankingEmptyProps) {
  const copy = RANKING_EMPTY_COPY[variant];

  const content = (
    <>
      <VariantIcon variant={variant} />
      <p className="text-lg leading-[1.2] font-semibold text-foreground">{copy.title}</p>
      <p className="text-sm leading-[1.5] font-normal text-muted-foreground">
        {variant === 'filtered' && tagged ? RANKING_EMPTY_TAGGED_BODY : copy.body}
      </p>
      {variant === 'rookie' || variant === 'completed' ? (
        <Link href="/ranking" className={ctaClass} data-slot="ranking-empty-cta">
          {copy.cta}
        </Link>
      ) : null}
      {variant === 'error' ? (
        <Link href={retryHref ?? '/ranking'} className={ctaClass} data-slot="ranking-empty-cta">
          {copy.cta}
        </Link>
      ) : null}
    </>
  );

  if (variant === 'error') {
    return (
      <div
        role="alert"
        data-slot="ranking-error"
        className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-center"
      >
        {content}
      </div>
    );
  }

  return <div data-slot="ranking-empty" data-variant={variant} className="contents">{content}</div>;
}
