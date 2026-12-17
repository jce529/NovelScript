'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { SettingsRole } from '@/lib/settings/viewer';
import {
  SETTINGS_GROUP_LABEL,
  activeSettingsHref,
  visibleSettingsMenu,
  type SettingsMenuGroup,
  type SettingsMenuItem,
} from './settings-menu';

const FOCUS_RING = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function grouped(items: SettingsMenuItem[]): [SettingsMenuGroup, SettingsMenuItem[]][] {
  const out: [SettingsMenuGroup, SettingsMenuItem[]][] = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (last && last[0] === item.group) last[1].push(item);
    else out.push([item.group, [item]]);
  }
  return out;
}

/**
 * 32-02 settings menu. Desktop (>=768px): 240px side menu with group headings. Mobile: sticky
 * horizontal chip row under the 56px header; only the chip row scrolls sideways and the current
 * chip is centred on mount. A reader never gets the `작가` group (removed from the DOM, D-03·D-14).
 */
export function SettingsNav({ role, pathname: pathnameProp }: { role: SettingsRole; pathname?: string }) {
  const currentPath = usePathname() ?? '';
  const pathname = pathnameProp ?? currentPath;
  const items = visibleSettingsMenu(role);
  const active = activeSettingsHref(pathname, items);
  const groups = grouped(items);
  const chipRef = useRef<HTMLAnchorElement | null>(null);

  // Previous pathname, not a first-render flag: Strict Mode runs mount effects twice, which would
  // defeat a boolean guard and focus the heading on first load.
  const lastPathname = useRef(pathname);

  useEffect(() => {
    chipRef.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [active]);

  // UI-SPEC: after moving between settings screens, focus the body's first h2 and start at the top.
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    const heading = document.querySelector<HTMLElement>('[data-settings-main] h2');
    window.scrollTo({ top: 0 });
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }, [pathname]);

  return (
    <>
      <nav aria-label="설정 메뉴" className="hidden w-60 shrink-0 md:block md:self-stretch" data-settings-nav="side">
        <div className="sticky top-[72px] rounded-lg border border-border bg-card p-2">
          {groups.map(([group, groupItems], index) => (
            <div key={group} className={index > 0 ? 'mt-2 border-t border-border pt-2' : undefined}>
              <p className="px-3 py-2 text-sm font-semibold text-muted-foreground">{SETTINGS_GROUP_LABEL[group]}</p>
              <ul className="flex flex-col">
                {groupItems.map((item) => {
                  const current = item.href === active;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={current ? 'page' : undefined}
                        className={`relative flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold ${FOCUS_RING} ${
                          current
                            ? 'bg-primary/10 text-primary before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary'
                            : 'text-foreground hover:bg-muted'
                        }`}
                      >
                        <Icon className="size-4 shrink-0" aria-hidden />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <nav
        aria-label="설정 메뉴"
        className="sticky top-14 z-10 -mx-4 border-b border-border bg-background md:hidden"
        data-settings-nav="chips"
      >
        <div className="relative">
          <ul className="flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
            {groups.map(([group, groupItems]) =>
              groupItems.map((item, index) => {
                const current = item.href === active;
                return (
                  <li key={item.href} className="shrink-0">
                    <Link
                      href={item.href}
                      ref={current ? chipRef : undefined}
                      aria-current={current ? 'page' : undefined}
                      className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${FOCUS_RING} ${
                        current
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      {index === 0 && <span className="sr-only">{SETTINGS_GROUP_LABEL[group]}: </span>}
                      {item.chip}
                    </Link>
                  </li>
                );
              }),
            )}
          </ul>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-background to-transparent"
          />
        </div>
      </nav>
    </>
  );
}
