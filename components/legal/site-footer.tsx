'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BUSINESS_INFO, businessLines, contactLines, type BusinessInfo } from '@/lib/legal/business-info';
import { AI_USE_NOTICE } from '@/lib/legal/documents';
import { HELP_LINKS, isFooterVisible, POLICY_LINKS } from '@/lib/legal/routes';

const LINK =
  'inline-flex min-h-11 items-center text-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function LinkGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="flex min-w-0 flex-col items-start">
      <p className="pb-1 text-xs font-semibold">{label}</p>
      {children}
    </nav>
  );
}

/** 루트 레이아웃에 한 번만 둔다. 비어 있는 사업자 정보·문의처는 줄째로 나오지 않는다. */
export function SiteFooter({ info = BUSINESS_INFO }: { info?: BusinessInfo }) {
  const pathname = usePathname();
  if (!isFooterVisible(pathname)) return null;

  const business = businessLines(info);
  const contacts = contactLines(info);

  return (
    <footer data-site-footer className="mt-auto border-t border-border bg-muted/50">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-2 flex min-w-0 flex-col gap-2 md:col-span-1">
            <p className="font-semibold">NovelScript</p>
            <p className="text-sm text-muted-foreground">웹소설을 쓰고 읽는 곳</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{AI_USE_NOTICE}</p>
            {business.length > 0 && (
              <dl data-footer="business" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {business.map((line) => (
                  <div key={line.label} className="flex min-w-0 gap-1">
                    <dt className="shrink-0">{line.label}</dt>
                    <dd className="min-w-0 break-words">{line.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <LinkGroup label="정책">
            {POLICY_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={`${LINK} ${link.href === '/privacy' ? 'font-semibold' : ''}`}>
                {link.label}
              </Link>
            ))}
          </LinkGroup>
          <LinkGroup label="도움">
            {HELP_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={LINK}>{link.label}</Link>
            ))}
          </LinkGroup>
          {contacts.length > 0 && (
            <div data-footer="contact" className="col-span-2 flex min-w-0 flex-col gap-1 md:col-span-1">
              <p className="pb-1 text-xs font-semibold">문의처</p>
              {contacts.map((line) => (
                <p key={line.label} className="text-sm break-words text-muted-foreground">
                  {line.label} {line.href ? <a href={line.href} className="hover:underline">{line.value}</a> : line.value}
                </p>
              ))}
            </div>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground break-keep">
          작품의 저작권은 각 작가에게 있어요. 허락 없이 복제하거나 배포할 수 없어요.
          <br />© NovelScript
        </p>
      </div>
    </footer>
  );
}
