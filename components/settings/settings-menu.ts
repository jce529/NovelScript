import { FolderOpen, KeyRound, Plug, User, Wallet, type LucideIcon } from 'lucide-react';
import type { SettingsRole } from '@/lib/settings/viewer';

export type SettingsMenuGroup = 'account' | 'writer';

export interface SettingsMenuItem {
  group: SettingsMenuGroup;
  /** Desktop side-menu label. */
  label: string;
  /** Mobile chip label (short). */
  chip: string;
  href: string;
  icon: LucideIcon;
  roles: readonly SettingsRole[];
}

export const SETTINGS_GROUP_LABEL: Record<SettingsMenuGroup, string> = {
  account: '계정',
  writer: '작가',
};

/**
 * 32-UI-SPEC menu contract `{group, label, href, icon, roles}` (D-14). Phase 33 adds reader
 * account items (nickname, auto payment) as more `account` rows here.
 */
export const SETTINGS_MENU: readonly SettingsMenuItem[] = [
  { group: 'account', label: '내 계정', chip: '내 계정', href: '/settings/account', icon: User, roles: ['reader', 'writer'] },
  { group: 'account', label: '지갑', chip: '지갑', href: '/settings/wallet', icon: Wallet, roles: ['reader', 'writer'] },
  { group: 'writer', label: '작가 프로필', chip: '작가 프로필', href: '/settings/writer', icon: User, roles: ['writer'] },
  { group: 'writer', label: 'AI 키 · 모델 · 사용량', chip: 'AI 키', href: '/settings/writer/ai', icon: KeyRound, roles: ['writer'] },
  { group: 'writer', label: 'AI 커넥터', chip: 'AI 커넥터', href: '/settings/writer/ai/connectors', icon: Plug, roles: ['writer'] },
  { group: 'writer', label: '작품 기본값 · 내 작품', chip: '작품', href: '/settings/writer/works', icon: FolderOpen, roles: ['writer'] },
];

export const SETTINGS_HOME_HREF = SETTINGS_MENU[0].href;

export function visibleSettingsMenu(role: SettingsRole): SettingsMenuItem[] {
  return SETTINGS_MENU.filter((item) => item.roles.includes(role));
}

/**
 * The current item is the longest menu href that equals or prefixes the path, so
 * /settings/writer/ai/connectors marks `AI 커넥터`, not `AI 키` or `작가 프로필`.
 */
export function activeSettingsHref(pathname: string, items: readonly SettingsMenuItem[] = SETTINGS_MENU): string | null {
  let best: string | null = null;
  for (const { href } of items) {
    if ((pathname === href || pathname.startsWith(`${href}/`)) && (!best || href.length > best.length)) best = href;
  }
  return best;
}
