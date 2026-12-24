'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Admin section links, rendered once by app/admin/layout.tsx. Keeping the 27-06 `검색어 운영`
 * entry here (instead of app/admin/page.tsx) leaves the queue page and its tabs untouched for
 * Phase 29, which adds a `댓글 신고` tab there.
 */
export const ADMIN_NAV_ITEMS = [
  { href: '/admin', label: '신고 관리' },
  { href: '/admin/search', label: '검색어 운영' },
  { href: '/admin/refunds', label: '환불' },
] as const;

/** `/admin` is active only on the queue page itself; deeper routes match by prefix. */
export function isAdminNavActive(pathname: string, href: string): boolean {
  return href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname() ?? '';
  return (
    <nav aria-label="관리자 메뉴" className="mb-4 flex flex-wrap gap-4 border-b border-border">
      {ADMIN_NAV_ITEMS.map((item) => {
        const active = isAdminNavActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring ${
              active ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
