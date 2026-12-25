'use client';

/**
 * 31-02/31-03: presentation pieces shared by /studio/economy and /studio/earnings (UI-SPEC "상태" and
 * "표 정렬"). No data access here. The daily bar charts stay per screen (31-03 must not import daily-bars).
 */

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { LoaderCircle, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const MINUS = '−';

export function formatNumber(n: number): string {
  return n.toLocaleString('ko-KR');
}

/** `+1,234` / `−1,234` (U+2212). Zero is `+0` unless `zeroPlain`. */
export function formatSigned(n: number, zeroPlain = false): string {
  if (n < 0) return `${MINUS}${formatNumber(Math.abs(n))}`;
  if (n === 0 && zeroPlain) return '0';
  return `+${formatNumber(n)}`;
}

/** Spend is shown as a decrease: `−1,234` (0 stays `0`). */
export function formatSpend(n: number): string {
  return n === 0 ? '0' : `${MINUS}${formatNumber(n)}`;
}

export const FOCUS_RING = 'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
export const CARD = 'rounded-xl border bg-card text-card-foreground';
export const NUM = 'text-right tabular-nums';

export function Breadcrumb({ current }: { current: string }) {
  return (
    <nav aria-label="현재 위치" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1 truncate text-sm text-muted-foreground">
        <li className="shrink-0"><Link href="/studio" className={cn('inline-flex min-h-11 items-center rounded-sm hover:text-foreground hover:underline md:min-h-0', FOCUS_RING)}>내 스튜디오</Link></li>
        <li aria-hidden="true">/</li>
        <li className="shrink-0"><Link href="/studio/dashboard" className={cn('inline-flex min-h-11 items-center rounded-sm hover:text-foreground hover:underline md:min-h-0', FOCUS_RING)}>대시보드</Link></li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" className="truncate text-foreground">{current}</li>
      </ol>
    </nav>
  );
}

/**
 * Navigation that keeps the previous content visible (opacity 60%) while the server page re-renders.
 * `announce` is read by a polite live region once the new params are on screen.
 */
export function useParamNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const go = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  };
  const refresh = () => startTransition(() => router.refresh());
  return { pending, go, refresh };
}

export type SegmentOption<T extends string> = { value: T; label: string };

/** `7일 | 이번 달 | 30일` radiogroup with roving arrow keys. */
export function Segment<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = options.findIndex((o) => o.value === value);
  const move = (next: number) => {
    const i = (next + options.length) % options.length;
    refs.current[i]?.focus();
    onChange(options[i].value);
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('grid shrink-0 auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1', className)}
    >
      {options.map((option, i) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (index < 0 && i === 0) ? 0 : -1}
            onClick={() => !checked && onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); move(i + 1); }
              if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); move(i - 1); }
            }}
            className={cn(
              'min-h-11 rounded-md px-3 text-sm font-semibold whitespace-nowrap md:min-h-9',
              checked ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              FOCUS_RING,
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Polite one-line announcement after a period / filter change (`최근 30일 기준으로 갱신됐어요`). */
export function LiveAnnouncement({ message }: { message: string }) {
  const [text, setText] = useState('');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setText(message);
  }, [message]);
  return <p aria-live="polite" className="sr-only">{text}</p>;
}

export function PendingSpinner({ pending }: { pending: boolean }) {
  return (
    <span className="inline-flex size-5 items-center justify-center" aria-hidden={!pending}>
      {pending ? <LoaderCircle className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="불러오는 중" /> : null}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  unit = '토큰',
  description,
  error,
  badge,
  href,
  trailing,
}: {
  label: string;
  value: string | null;
  unit?: string | null;
  description: ReactNode;
  error?: boolean;
  badge?: ReactNode;
  href?: string | null;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <dt className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
        <span>{label}</span>
        {badge}
      </dt>
      <dd className="mt-2 flex flex-wrap items-baseline gap-x-1">
        {error || value === null ? (
          <span className="text-sm text-muted-foreground">불러오지 못했어요</span>
        ) : (
          <>
            <span className="min-w-0 text-lg leading-[1.2] font-semibold tabular-nums min-[360px]:text-2xl">{value}</span>
            {unit ? <span className="text-xs whitespace-nowrap text-muted-foreground">{unit}</span> : null}
          </>
        )}
      </dd>
      <dd className="mt-1 flex items-center justify-between gap-1 text-xs text-muted-foreground">
        <span>{description}</span>
        {trailing}
      </dd>
    </>
  );
  if (href) {
    return (
      <div className="min-w-0 last:odd:col-span-2 md:last:odd:col-span-1">
        <Link href={href} className={cn(CARD, 'block h-full p-4 hover:bg-muted/50', FOCUS_RING)}>
          <dl>{body}</dl>
        </Link>
      </div>
    );
  }
  return (
    <div className={cn(CARD, 'min-w-0 p-4 last:odd:col-span-2 md:last:odd:col-span-1')}>
      <dl>{body}</dl>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <span className="flex size-[52px] items-center justify-center rounded-full bg-muted">
        <Icon aria-hidden="true" className="size-6 text-muted-foreground" />
      </span>
      <p className="mt-3 text-base font-semibold">{title}</p>
      {body ? <p className="mt-1 max-w-[320px] text-sm text-muted-foreground">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function PrimaryLinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonVariants({ className: 'h-auto min-h-11 px-4 font-semibold' })}>
      {children}
    </Link>
  );
}

/** `{카드명}을 불러오지 못했어요` card error with a refresh retry. */
export function CardError({ name, onRetry, pending }: { name: string; onRetry: () => void; pending?: boolean }) {
  return (
    <div role="alert" className="flex flex-col items-center px-4 py-8 text-center">
      <span className="flex size-[52px] items-center justify-center rounded-full bg-destructive/10">
        <TriangleAlert aria-hidden="true" className="size-6 text-destructive" />
      </span>
      <p className="mt-3 text-base font-semibold">{`${name}${objectParticle(name)} 불러오지 못했어요`}</p>
      <p className="mt-1 max-w-[320px] text-sm text-muted-foreground">잠시 후 다시 시도해 주세요. 내역은 그대로예요.</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={pending}
        aria-label={`${name} 다시 시도`}
        className={buttonVariants({ variant: 'outline', className: 'mt-4 h-auto min-h-11 gap-2 px-4 font-semibold' })}
      >
        <RefreshCw aria-hidden="true" className="size-4" />
        다시 시도
      </button>
    </div>
  );
}

/** 을/를 by the last syllable's final consonant. */
export function objectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '을(를)';
  return code % 28 === 0 ? '를' : '을';
}

export function SectionCard({ title, actions, children, className }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn(CARD, 'min-w-0 p-4 md:p-6', className)} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Triggers a browser download of a same-origin CSV GET. Resolves false on failure (caller shows a toast). */
export async function downloadCsv(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return false;
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const encoded = /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1];
    const filename = encoded ? decodeURIComponent(encoded) : 'download.csv';
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    return true;
  } catch {
    return false;
  }
}

export const CSV_ERROR_TOAST = 'CSV를 만들지 못했어요. 잠시 후 다시 시도해 주세요.';
