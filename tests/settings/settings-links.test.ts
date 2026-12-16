import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { getHeaderVariant } from '@/lib/reader/navigation';

/**
 * 32-08 (D-02·D-05·D-08): every in-app account entry points at the settings hub.
 * The old account URL survives only as the permanent redirect page (app/account/page.tsx).
 */
const root = process.cwd();
const read = (rel: string) => readFileSync(path.resolve(root, rel), 'utf8');

/** A real `/account` path: not `/settings/account`, not `@/lib/auth/account`, not `/account-…`. */
const OLD_ACCOUNT = /(?<![\w/@.-])\/account(?![\w/-])/;
const REDIRECT_PAGE = path.join('app', 'account', 'page.tsx');

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(path.resolve(root, dir))) {
    const rel = path.join(dir, name);
    if (statSync(path.resolve(root, rel)).isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(name)) out.push(rel);
  }
  return out;
}

describe('account entry links (32-08)', () => {
  it('the account panel gear opens /settings and keeps the 30·31 menu items', () => {
    const src = read('components/layout/account-panel.tsx');
    expect(src).toMatch(/href="\/settings"\s+aria-label="계정 설정"/);
    expect(src).toContain('<DashboardMenuItem isWriter={isWriter} />');
    expect(src).toContain('<EconomyMenuItems isWriter={isWriter} />');
  });

  it('the unverified comment notice links to /settings/account', () => {
    expect(read('components/reader/comment-panel.tsx')).toContain('<Link href="/settings/account"');
  });

  it('writer start and email completion return to /settings/account', () => {
    expect(read('app/write/start/actions.ts')).toContain("redirect('/settings/account')");
    expect(read('app/auth/complete-email/actions.ts')).toContain("redirect('/settings/account')");
  });

  it('settings screens use the compact header', () => {
    for (const p of ['/settings', '/settings/account', '/settings/writer', '/settings/writer/ai/connectors']) {
      expect(getHeaderVariant(p)).toBe('compact');
    }
  });

  it('no /account literal is left in app, components or lib outside the redirect page', () => {
    const hits = ['app', 'components', 'lib']
      .flatMap(sourceFiles)
      .filter((f) => f !== REDIRECT_PAGE)
      .flatMap((f) => read(f).split(/\r?\n/).flatMap((line, i) => (OLD_ACCOUNT.test(line) ? [`${f}:${i + 1}`] : [])));
    expect(hits).toEqual([]);
  });
});
