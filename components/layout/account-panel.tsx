'use client';

import { useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import { Settings, X, Coins } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { signOutAction } from '@/lib/auth/actions';
import { AdminMenuLink } from '@/components/layout/admin-menu-link';
import { STUDIO_DASHBOARD_HREF } from '@/components/studio/dashboard-entry-link';
import { DASHBOARD_ROUTES, resolveDashboardLink } from '@/lib/studio/dashboard-routes';

/**
 * 30-07 (D-16): 스튜디오 항목 바로 아래, writer에게만 보이는 `대시보드` 항목 하나.
 * Phase 31(경제·정산)·32(설정 허브) 메뉴 항목은 각 phase가 따로 추가한다.
 */
export function DashboardMenuItem({ isWriter }: { isWriter: boolean }) {
  if (!isWriter) return null;
  return (
    <Link
      href={STUDIO_DASHBOARD_HREF}
      className="flex h-9 items-center justify-center rounded-lg border text-sm font-medium hover:bg-muted"
    >
      대시보드
    </Link>
  );
}

/**
 * 31-04 (D-03): writer-only `경제 관리` · `정산·수익` items under the dashboard item. hrefs come from
 * DASHBOARD_ROUTES (no path literals here); a disabled entry renders nothing. 44px rows, the item for the
 * current path gets aria-current="page".
 */
const ECONOMY_MENU = [
  { key: 'economy', label: '경제 관리', entry: DASHBOARD_ROUTES.economy },
  { key: 'earnings', label: '정산·수익', entry: DASHBOARD_ROUTES.earnings },
] as const;

export function EconomyMenuItems({ isWriter }: { isWriter: boolean }) {
  const pathname = usePathname();
  if (!isWriter) return null;
  return (
    <>
      {ECONOMY_MENU.map((item) => {
        const link = resolveDashboardLink(item.entry);
        if (link.kind !== 'link') return null;
        const current = pathname === link.href;
        return (
          <Link
            key={item.key}
            href={link.href}
            aria-current={current ? 'page' : undefined}
            className="flex min-h-11 items-center justify-center rounded-lg border text-sm font-medium hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

/** A click on any link inside the panel is a navigation: the panel closes instead of staying over the new page. */
export function isPanelNavigationClick(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && target.closest('a[href]') !== null;
}

export function AccountPanel({
  displayName, isWriter, balance,
}: { displayName: string; isWriter: boolean; balance: number }) {
  const pathname = usePathname();
  // The panel is open only for the path it was opened on, so any route change (link, back/forward) closes it.
  const [openOnPath, setOpenOnPath] = useState<string | null>(null);
  const open = openOnPath !== null && openOnPath === pathname;
  const closeOnLink = (event: MouseEvent<HTMLDivElement>) => {
    if (isPanelNavigationClick(event.target)) setOpenOnPath(null);
  };
  return (
    <Popover open={open} onOpenChange={(next) => setOpenOnPath(next ? pathname : null)}>
      <PopoverTrigger
        aria-label="계정 메뉴"
        className="flex size-8 items-center justify-center rounded-full bg-muted text-sm font-medium hover:bg-muted/70"
      >
        {displayName.slice(0, 1)}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72" onClick={closeOnLink}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex size-9 items-center justify-center rounded-full bg-muted text-sm font-medium">
              {displayName.slice(0, 1)}
            </div>
            <span className="font-medium">{displayName}</span>
          </div>
          <div className="flex items-center gap-1">
            <Link
              href="/settings"
              aria-label="계정 설정"
              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
            >
              <Settings className="size-4" />
            </Link>
            <PopoverPrimitive.Close
              aria-label="닫기"
              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
            >
              <X className="size-4" />
            </PopoverPrimitive.Close>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-secondary px-3 py-2 text-sm">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Coins className="size-4" /> 보유 토큰
          </span>
          <span className="font-medium">{balance.toLocaleString()}</span>
        </div>

        <Link
          href={isWriter ? '/studio' : '/write/start'}
          className="flex h-9 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/80"
        >
          {isWriter ? '작품 관리하기' : '작가 시작하기'}
        </Link>

        <DashboardMenuItem isWriter={isWriter} />

        <EconomyMenuItems isWriter={isWriter} />

        <AdminMenuLink />

        <form action={signOutAction}>
          <button type="submit" className="w-full text-center text-xs text-muted-foreground hover:underline">
            로그아웃
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
