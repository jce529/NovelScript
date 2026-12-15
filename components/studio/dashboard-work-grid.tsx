'use client';

/**
 * 30-06 (HUB-01): 작가 대시보드 작품 카드 그리드 · 작품 0개 빈 상태 · 목록 조회 오류.
 *
 * - 입력은 30-04 로더 DTO(`DashboardWorksResult`)를 그대로 받고, 칩·비율 계산은 모두
 *   `lib/studio/dashboard-derive.ts`(30-03)에 맡긴다. 여기서는 표시 문자열만 조립한다.
 * - 카드 = 래퍼 div 안에 선택 `button`(aria-pressed)과 `작품 홈으로` 링크가 형제로 있다(중첩 금지).
 * - 선택은 페이지 이동이 없다(D-08). URL 반영(router.replace)은 부모(30-07)가 `onSelectWork`로 한다.
 *   넘기는 ID는 owner-scoped DTO에 있는 `work.id`뿐이고 서버 로더가 다시 검증한다(T-30-09).
 */

import { useId } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight, Plus, TriangleAlert } from 'lucide-react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type { DashboardWork, DashboardWorksResult } from '@/lib/studio/dashboard-data';
import {
  deriveCardRates,
  derivePriceChip,
  deriveSerialChip,
  type Chip,
} from '@/lib/studio/dashboard-derive';

// ---------------------------------------------------------------------------
// 순수 도우미
// ---------------------------------------------------------------------------

export const DASHBOARD_PATH = '/studio/dashboard';
export const NEW_WORK_PATH = '/studio/works/new';

/** 카드 선택 시 부모가 `router.replace(href, { scroll: false })`에 넘길 URL. */
export function workSelectionHref(workId: string): string {
  return `${DASHBOARD_PATH}?work=${encodeURIComponent(workId)}`;
}

/** `작품 홈으로` 링크 대상. */
export function workHomeHref(workId: string): string {
  return `/studio/${encodeURIComponent(workId)}`;
}

export type WorkGridState = 'list' | 'empty' | 'error';

/** 목록 실패와 작품 0개를 구분한다. 부모는 `empty`일 때만 통계 영역을 숨기고 aside는 항상 남긴다(A1). */
export function resolveWorkGridState(result: DashboardWorksResult | null | undefined): WorkGridState {
  if (!result || result.status !== 'ok') return 'error';
  return result.works.length === 0 ? 'empty' : 'list';
}

const KST_MONTH_DAY = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
});

/** ISO 시각 → KST `{M}월 {D}일`(0 채움 없음). 값이 없거나 잘못되면 null. */
export function formatKstMonthDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = KST_MONTH_DAY.formatToParts(date);
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!month || !day) return null;
  return `${Number(month)}월 ${Number(day)}일`;
}

const formatPercent = (value: number | null): string =>
  value === null ? '—' : `${value.toLocaleString('ko-KR')}%`;

export type WorkCardView = {
  id: string;
  title: string;
  coverImageUrl: string | null;
  serialChip: Chip;
  priceChip: Chip;
  latestLine: string;
  ratesLine: string;
  homeHref: string;
  selectionHref: string;
};

/** DTO → 카드 표시 값. 칩·비율은 30-03 derive 함수 결과를 그대로 쓴다. */
export function buildWorkCardView(work: DashboardWork): WorkCardView {
  const serialChip = deriveSerialChip(work.chapters, work.serialStatus);
  const { label: priceLabel, tone: priceTone } = derivePriceChip(work.chapters);
  const rates = deriveCardRates(work.cardMetrics.status === 'ok' ? work.cardMetrics.summary : null);

  let latestLine = '아직 공개한 회차가 없어요';
  if (work.latestLiveChapter) {
    const date = formatKstMonthDay(work.latestLiveChapter.publishedAt ?? work.lastActivityAt);
    const number = work.latestLiveChapter.number.toLocaleString('ko-KR');
    latestLine = date ? `최신 ${number}화 · ${date} 업데이트` : `최신 ${number}화`;
  }

  return {
    id: work.id,
    title: work.title,
    coverImageUrl: work.coverImageUrl,
    serialChip,
    priceChip: { label: priceLabel, tone: priceTone },
    latestLine,
    ratesLine: `연독률 ${formatPercent(rates.retentionPercent)} · 완독률 ${formatPercent(rates.completionPercent)}`,
    homeHref: workHomeHref(work.id),
    selectionHref: workSelectionHref(work.id),
  };
}

// ---------------------------------------------------------------------------
// 컴포넌트
// ---------------------------------------------------------------------------

function CardChip({ chip }: { chip: Chip }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-4xl px-2 text-xs font-semibold whitespace-nowrap',
        chip.tone === 'indigo' ? 'bg-primary/10 text-primary' : 'bg-secondary text-secondary-foreground',
      )}
    >
      {chip.label}
    </span>
  );
}

function CardCover({ url }: { url: string | null }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" loading="lazy" className="h-[88px] w-16 shrink-0 rounded-lg object-cover" />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="block h-[88px] w-16 shrink-0 rounded-lg border"
      style={{
        backgroundImage: 'repeating-linear-gradient(45deg, var(--muted) 0 8px, var(--background) 8px 16px)',
      }}
    />
  );
}

export type DashboardWorkCardProps = {
  work: DashboardWork;
  selected: boolean;
  /** 카드 선택. 인자는 DTO의 `work.id`. */
  onSelect: (workId: string) => void;
};

export function DashboardWorkCard({ work, selected, onSelect }: DashboardWorkCardProps) {
  const view = buildWorkCardView(work);
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border bg-card',
        selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border',
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(view.id)}
        className="flex min-h-11 w-full gap-3 p-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <CardCover url={view.coverImageUrl} />
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex flex-wrap gap-2">
            <CardChip chip={view.serialChip} />
            <CardChip chip={view.priceChip} />
          </span>
          <span className="truncate text-base leading-tight font-semibold text-foreground" title={view.title}>
            {view.title}
          </span>
          <span className="text-sm text-muted-foreground">{view.latestLine}</span>
          <span className="text-sm text-muted-foreground">{view.ratesLine}</span>
        </span>
      </button>
      <Separator />
      <Link
        href={view.homeHref}
        aria-label={`${view.title} 작품 홈으로`}
        className="flex h-11 items-center gap-1 px-3 text-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        작품 홈으로
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}

/** 작품 0개 빈 상태(보드 30). 에디터 둘러보기 보조 버튼은 대응 경로가 없어 넣지 않는다(A2). */
export function DashboardWorkGridEmpty() {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col items-center gap-2 rounded-xl border bg-card px-4 py-8 text-center"
    >
      <BookOpen aria-hidden="true" className="size-10 text-muted-foreground" />
      <h2 id={headingId} className="text-base font-semibold">
        아직 작품이 없어요
      </h2>
      <p className="text-sm text-muted-foreground">첫 작품을 만들고 설정집과 회차를 쓰기 시작해 보세요.</p>
      <Link href={NEW_WORK_PATH} className={buttonVariants({ className: 'mt-2 min-h-11 px-4 font-semibold md:min-h-10' })}>
        <Plus aria-hidden="true" />새 작품 만들기
      </Link>
    </section>
  );
}

export type DashboardWorkGridErrorProps = {
  onRetry: () => void;
  retrying?: boolean;
};

/** 작품 목록 조회 실패 블록. aside는 부모가 독립적으로 렌더한다. */
export function DashboardWorkGridError({ onRetry, retrying = false }: DashboardWorkGridErrorProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4"
    >
      <TriangleAlert aria-hidden="true" className="size-5 text-destructive" />
      <h2 id={headingId} className="text-base font-semibold">
        작품을 불러오지 못했어요
      </h2>
      <p className="text-sm text-muted-foreground">새로고침해 주세요.</p>
      <Button
        type="button"
        variant="outline"
        onClick={onRetry}
        disabled={retrying}
        className="mt-2 min-h-11 px-4 font-semibold md:min-h-10"
      >
        다시 시도
      </Button>
    </section>
  );
}

export type DashboardWorkGridProps = {
  works: DashboardWorksResult;
  /** 현재 선택된 작품 ID(부모가 URL `?work=`·첫 진입 규칙으로 정한 값). */
  selectedWorkId: string | null;
  /** 카드 선택 콜백. 부모가 `router.replace(workSelectionHref(id), { scroll: false })`를 호출한다. */
  onSelectWork: (workId: string) => void;
  /** 목록 오류의 `다시 시도`. 보통 `router.refresh()`. */
  onRetry: () => void;
  retrying?: boolean;
};

/** 목록 / 빈 상태 / 오류를 `resolveWorkGridState`로 골라 렌더한다. */
export function DashboardWorkGrid({ works, selectedWorkId, onSelectWork, onRetry, retrying }: DashboardWorkGridProps) {
  const headingId = useId();
  const state = resolveWorkGridState(works);
  if (state === 'error') return <DashboardWorkGridError onRetry={onRetry} retrying={retrying} />;
  if (state === 'empty' || works.status !== 'ok') return <DashboardWorkGridEmpty />;

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="sr-only">
        작품 목록
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
        {works.works.map((work) => (
          <DashboardWorkCard
            key={work.id}
            work={work}
            selected={work.id === selectedWorkId}
            onSelect={onSelectWork}
          />
        ))}
      </div>
    </section>
  );
}
