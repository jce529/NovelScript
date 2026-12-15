/**
 * 30-05 (HUB-02): 작가 대시보드 통계 카드의 그래프 영역(UI-SPEC "그래프 영역", "모드 1/2", "접근성").
 *
 * 수학은 전부 `lib/studio/dashboard-derive.ts`(deriveCompletionChart / deriveDropoffChart) 결과를 그대로 쓴다.
 * 이 파일은 좌표를 문자열로 바꾸고 그리기만 한다.
 *  - 직접 SVG: viewBox 0 0 100 100, preserveAspectRatio none, non-scaling stroke.
 *  - null 회차는 선을 끊는다(구간마다 별도 polyline/polygon, 단독 점은 4px div).
 *  - 점 마커(최대 하락, 단독 점)는 SVG 왜곡을 피하려고 절대 위치 div로 그린다.
 *  - SVG role=img + 요약 aria-label, 같은 패널에 sr-only 데이터 표. 하락의 의미는 인사이트 칩 텍스트가 전달한다.
 */

import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import type { CompletionChart, CompletionPoint, DropoffChart } from '@/lib/studio/dashboard-derive';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// 공통 칩·문구
// ---------------------------------------------------------------------------

export const CHIP_BASE = 'inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-semibold';
export const AMBER_CHIP = cn(CHIP_BASE, 'bg-amber-100 text-amber-800');
export const GRAY_CHIP = cn(CHIP_BASE, 'bg-muted text-foreground/80');

export const EMPTY_NOTE_DEFAULT = '발행한 회차가 생기면 통계가 쌓여요.';
export const EMPTY_NOTE_CHAPTER = '이 회차는 아직 읽은 독자가 없어요.';

const CHART_HEIGHT = 'h-44 lg:h-52';

/** 모바일 44px, 데스크톱(md 이상) 32px 터치 대상. */
const CHAPTER_BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-8 md:min-w-8';

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);
const pointsAttr = (pts: readonly { x: number; y: number }[]): string =>
  pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
const areaAttr = (pts: readonly { x: number; y: number }[]): string =>
  `${fmt(pts[0].x)},100 ${pointsAttr(pts)} ${fmt(pts[pts.length - 1].x)},100`;

// ---------------------------------------------------------------------------
// 상태 블록
// ---------------------------------------------------------------------------

/** 데이터 없음: 칩 + 보조 문구, 선·축 없이 점선 가이드만. */
export function DashboardChartEmpty({ note = EMPTY_NOTE_DEFAULT }: { note?: string }) {
  return (
    <div
      data-chart-state="empty"
      className={cn(
        CHART_HEIGHT,
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 text-center'
      )}
    >
      <span className={GRAY_CHIP}>데이터 없음</span>
      <span className="text-sm text-muted-foreground">{note}</span>
    </div>
  );
}

/** 회차 전환 중 그래프 영역 스켈레톤. reduced-motion이면 pulse를 끈다. */
export function DashboardChartSkeleton() {
  return (
    <div aria-busy="true" data-chart-state="loading" className={cn(CHART_HEIGHT, 'ml-10')}>
      <div className="size-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <span className="sr-only">그래프를 불러오는 중이에요.</span>
    </div>
  );
}

/** 회차 내 이탈 RPC 실패: 그래프 영역만 대체한다. */
export function DashboardChartError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      data-chart-state="error"
      className={cn(
        CHART_HEIGHT,
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-border px-4 text-center'
      )}
    >
      <TriangleAlert aria-hidden className="size-5 text-destructive" />
      <p className="text-sm text-foreground">이 회차의 이탈 구간을 불러오지 못했어요.</p>
      <Button type="button" variant="outline" className="h-11 px-3 md:h-9" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 그래프 틀
// ---------------------------------------------------------------------------

function ChartFrame({ children }: { children: ReactNode }) {
  return (
    <div className={cn(CHART_HEIGHT, 'relative ml-10 border-b border-l border-border')}>
      <span aria-hidden className="absolute -top-2 -left-10 text-xs font-semibold text-muted-foreground">
        100%
      </span>
      <span aria-hidden className="absolute top-[calc(50%-8px)] -left-9 text-xs font-semibold text-muted-foreground">
        50%
      </span>
      <span aria-hidden className="absolute -bottom-2 -left-4 text-xs font-semibold text-muted-foreground">
        0
      </span>
      <div aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
      {children}
    </div>
  );
}

function Line({ pts }: { pts: readonly { x: number; y: number }[] }) {
  return (
    <g data-segment="">
      <polygon points={areaAttr(pts)} className="fill-primary/12" />
      <polyline
        points={pointsAttr(pts)}
        fill="none"
        className="stroke-primary"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

function Dot({ x, y, kind }: { x: number; y: number; kind: 'marker' | 'lone' }) {
  return (
    <div
      aria-hidden
      data-marker={kind === 'marker' ? 'largest-drop' : undefined}
      data-lone-point={kind === 'lone' ? '' : undefined}
      className={cn(
        'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full',
        kind === 'marker' ? 'size-3 border-2 border-background bg-destructive' : 'size-1 bg-primary'
      )}
      style={{ left: `${fmt(x)}%`, top: `${fmt(y)}%` }}
    />
  );
}

// ---------------------------------------------------------------------------
// 요약 문구(aria-label)
// ---------------------------------------------------------------------------

export function completionChartLabel(chart: CompletionChart): string {
  let label = `회차별 완독률 꺾은선 그래프. 공개 ${chart.points.length}개 회차`;
  if (chart.highest && chart.lowest) {
    label += `, 가장 높은 ${chart.highest.number}화 ${chart.highest.valuePercent}%, 가장 낮은 ${chart.lowest.number}화 ${chart.lowest.valuePercent}%`;
  }
  label += '.';
  if (chart.insight) label += ` ${chart.insight.chip}.`;
  if (chart.nullCount > 0) label += ` ${chart.nullCount}개 회차는 데이터 없음.`;
  return label;
}

export function dropoffChartLabel(chart: DropoffChart, chapterNumber: number): string {
  const end = chart.points.at(-1)?.remainingRounded ?? 0;
  let label = `${chapterNumber}화 본문 위치별 남은 독자 비율 곡선. 본문 시작 100%, 본문 끝 ${end}%.`;
  if (chart.insight) label += ` ${chart.insight.chip}.`;
  return label;
}

// ---------------------------------------------------------------------------
// DashboardChart
// ---------------------------------------------------------------------------

export type DashboardChartProps =
  | { variant: 'completion'; chart: CompletionChart }
  | { variant: 'dropoff'; chart: DropoffChart; chapterNumber: number };

/**
 * 그래프 영역 하나(곡선·마커·sr-only 표). 빈 데이터면 `데이터 없음` 블록을 그린다.
 * x축(회차 버튼·위치 라벨)은 `CompletionChapterButtons` / `DropoffAxis` / `DropoffChapterButtons`.
 */
export function DashboardChart(props: DashboardChartProps) {
  if (props.variant === 'completion') return <CompletionChartView chart={props.chart} />;
  return <DropoffChartView chart={props.chart} chapterNumber={props.chapterNumber} />;
}

function CompletionChartView({ chart }: { chart: CompletionChart }) {
  if (chart.empty) return <DashboardChartEmpty />;

  const valued = (i: number) => chart.points[i] as CompletionPoint & { y: number };
  const lines = chart.segments.filter((seg) => seg.length >= 2).map((seg) => seg.map(valued));
  const lone = chart.segments.filter((seg) => seg.length === 1).map((seg) => valued(seg[0]));
  const marker = chart.markerIndex !== null ? valued(chart.markerIndex) : null;

  return (
    <div data-chart="completion">
      <ChartFrame>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={completionChartLabel(chart)}
          className="absolute inset-0 size-full overflow-visible"
        >
          {lines.map((pts) => (
            <Line key={pts[0].chapterId} pts={pts} />
          ))}
        </svg>
        {lone.map((p) => (
          <Dot key={p.chapterId} x={p.x} y={p.y} kind="lone" />
        ))}
        {marker ? <Dot x={marker.x} y={marker.y} kind="marker" /> : null}
      </ChartFrame>
      <table className="sr-only">
        <caption>회차별 완독률 데이터</caption>
        <thead>
          <tr>
            <th scope="col">회차</th>
            <th scope="col">도달</th>
            <th scope="col">완독</th>
            <th scope="col">완독률</th>
          </tr>
        </thead>
        <tbody>
          {chart.points.map((p) => (
            <tr key={p.chapterId}>
              <th scope="row">{p.number}화</th>
              <td>{p.reached.toLocaleString('ko-KR')}명</td>
              <td>{p.completed.toLocaleString('ko-KR')}명</td>
              <td>{p.valuePercent === null ? '데이터 없음' : `${p.valuePercent}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DropoffChartView({ chart, chapterNumber }: { chart: DropoffChart; chapterNumber: number }) {
  if (chart.empty) return <DashboardChartEmpty note={EMPTY_NOTE_CHAPTER} />;

  const marker = chart.markerIndex !== null ? chart.points[chart.markerIndex] : null;

  return (
    <div data-chart="dropoff">
      <ChartFrame>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={dropoffChartLabel(chart, chapterNumber)}
          className="absolute inset-0 size-full overflow-visible"
        >
          <Line pts={chart.points} />
        </svg>
        {marker ? <Dot x={marker.x} y={marker.y} kind="marker" /> : null}
      </ChartFrame>
      <table className="sr-only">
        <caption>{chapterNumber}화 본문 위치별 남은 독자 비율</caption>
        <thead>
          <tr>
            <th scope="col">위치</th>
            <th scope="col">남은 독자 비율</th>
            <th scope="col">해당 구간 이탈 %p</th>
          </tr>
        </thead>
        <tbody>
          {chart.tableRows.map((row) => (
            <tr key={row.positionPercent}>
              <th scope="row">
                {row.positionPercent === 0 ? '본문 시작' : row.positionPercent === 100 ? '본문 끝' : `${row.positionPercent}%`}
              </th>
              <td>{row.remaining}%</td>
              <td>{row.drop === null ? '—' : `${row.drop}%p`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// x축: 회차 버튼 / 위치 라벨
// ---------------------------------------------------------------------------

/** 모드 1 x축 역할의 회차 버튼 줄. 누르면 `onChapterPick(chapterId)`(부모가 모드 2 전환·회차 요청). */
export function CompletionChapterButtons({
  points,
  onChapterPick,
  disabled = false,
}: {
  points: readonly Pick<CompletionPoint, 'chapterId' | 'number' | 'valuePercent'>[];
  onChapterPick: (chapterId: string) => void;
  disabled?: boolean;
}) {
  if (points.length === 0) return null;
  return (
    <div className="ml-10 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {points.map((p) => (
          <button
            key={p.chapterId}
            type="button"
            disabled={disabled}
            aria-label={`${p.number}화 이탈 구간 보기, ${p.valuePercent === null ? '완독률 없음' : `완독률 ${p.valuePercent}%`}`}
            onClick={() => onChapterPick(p.chapterId)}
            className={cn(CHAPTER_BUTTON, 'text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50')}
          >
            {p.number}화
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        회차를 누르면 <b className="font-semibold text-foreground">회차 내 이탈 구간</b>에서 그 회차의 스크롤 위치별
        이탈을 볼 수 있어요.
      </p>
    </div>
  );
}

/** 모드 2 x축 라벨(점 0/5/10/15/20에 대응). */
export function DropoffAxis() {
  return (
    <div aria-hidden className="ml-10 flex justify-between text-xs text-muted-foreground">
      <span>본문 시작</span>
      <span>25%</span>
      <span>50%</span>
      <span>75%</span>
      <span>본문 끝</span>
    </div>
  );
}

/** 모드 2 회차 번호 버튼 줄(`aria-pressed`, `aria-label="{n}화"`). */
export function DropoffChapterButtons({
  chapters,
  selectedChapterId,
  onChapterPick,
}: {
  chapters: readonly { id: string; number: number }[];
  selectedChapterId: string | null;
  onChapterPick: (chapterId: string) => void;
}) {
  if (chapters.length === 0) return null;
  return (
    <div className="ml-10 flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">회차:</span>
      {chapters.map((chapter) => {
        const selected = chapter.id === selectedChapterId;
        return (
          <button
            key={chapter.id}
            type="button"
            aria-pressed={selected}
            aria-label={`${chapter.number}화`}
            onClick={() => onChapterPick(chapter.id)}
            className={cn(
              CHAPTER_BUTTON,
              selected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {chapter.number}
          </button>
        );
      })}
    </div>
  );
}
