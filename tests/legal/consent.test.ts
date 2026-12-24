import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getUser: vi.fn(), signOut: vi.fn(), rpc: vi.fn(), rows: vi.fn(), filters: [] as unknown[][],
  redirect: vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); }),
}));
vi.mock('next/navigation', () => ({ redirect: m.redirect }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: m.getUser, signOut: m.signOut },
    rpc: m.rpc,
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: (...args: unknown[]) => { m.filters.push([table, ...args]); return q; },
        limit: m.rows,
        maybeSingle: async () => ({ data: { deleted_at: null } }),
      };
      return q;
    },
  }),
}));

import { finishLogin } from '@/lib/auth/finish-login';
import { needsConsent, pathAfterLogin, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal/consent';
import { acceptConsentAction, declineConsentAction, getConsentRequiredAction } from '@/lib/legal/consent-actions';
import { createClient } from '@/lib/supabase/server';

const client = async () => (await createClient()) as never;
function form(values: Record<string, string>) {
  const fd = new FormData();
  Object.entries(values).forEach(([key, value]) => fd.set(key, value));
  return fd;
}
const ALL = { age: 'on', terms: 'on', privacy: 'on' };

beforeEach(() => {
  vi.clearAllMocks();
  m.filters.length = 0;
  m.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  m.rows.mockResolvedValue({ data: [], error: null });
  m.rpc.mockResolvedValue({ error: null });
});

describe('needsConsent', () => {
  it('현재 문서 버전의 본인 기록만 확인한다', async () => {
    expect(await needsConsent(await client(), 'u1')).toBe(true);
    expect(m.filters).toEqual([
      ['terms_consents', 'user_id', 'u1'], ['terms_consents', 'terms_version', TERMS_VERSION], ['terms_consents', 'privacy_version', PRIVACY_VERSION],
    ]);
    m.rows.mockResolvedValue({ data: [{ id: 'c1' }], error: null });
    expect(await needsConsent(await client(), 'u1')).toBe(false);
  });

  it('0073이 없거나 조회에 실패하면 이용을 막지 않는다', async () => {
    m.rows.mockResolvedValue({ data: null, error: { code: 'PGRST205' } });
    expect(await needsConsent(await client(), 'u1')).toBe(false);
    m.rows.mockRejectedValue(new Error('network'));
    expect(await needsConsent(await client(), 'u1')).toBe(false);
  });
});

describe('로그인 뒤 이동', () => {
  it('동의가 없으면 돌아갈 주소와 함께 동의 화면으로 보낸다', async () => {
    const user = { id: 'u1', email: 'a@b.co' } as never;
    expect(await finishLogin(await client(), user, '/library')).toBe('/auth/consent?next=%2Flibrary');
  });
  it('비밀번호 재설정은 막지 않고 조회도 하지 않는다', async () => {
    expect(await pathAfterLogin(await client(), 'u1', '/auth/reset-password')).toBe('/auth/reset-password');
    expect(m.rows).not.toHaveBeenCalled();
  });
});

describe('acceptConsentAction', () => {
  it.each(['age', 'terms', 'privacy'])('%s가 빠지면 저장하지 않는다', async (missing) => {
    const values: Record<string, string> = { ...ALL };
    delete values[missing];
    expect((await acceptConsentAction({}, form(values))).error).toMatch(/필수 항목/);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it('서버가 정한 버전으로 저장하고 원래 화면으로 보낸다', async () => {
    await expect(acceptConsentAction({}, form({ ...ALL, next: '/library' }))).rejects.toThrow('REDIRECT:/library');
    expect(m.rpc).toHaveBeenCalledWith('accept_terms', {
      p_terms_version: TERMS_VERSION, p_privacy_version: PRIVACY_VERSION, p_age_confirmed: true,
    });
  });

  it('외부 주소로 보내지 않는다', async () => {
    await expect(acceptConsentAction({}, form({ ...ALL, next: '//evil.com' }))).rejects.toThrow(/^REDIRECT:\/$/);
  });

  it('저장에 실패하면 넘어가지 않고 DB 문구를 노출하지 않는다', async () => {
    m.rpc.mockResolvedValue({ error: { message: 'permission denied' } });
    const state = await acceptConsentAction({}, form(ALL));
    expect(state.error).toMatch(/저장하지 못했어요/);
    expect(state.error).not.toContain('permission');
  });

  it('세션이 없으면 로그인으로 보낸다', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    await expect(acceptConsentAction({}, form(ALL))).rejects.toThrow('REDIRECT:/login?next=%2Fauth%2Fconsent');
    expect(await getConsentRequiredAction()).toBe(false);
  });

  it('동의하지 않으면 로그아웃한다', async () => {
    await expect(declineConsentAction()).rejects.toThrow(/^REDIRECT:\/$/);
    expect(m.signOut).toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe('0073 terms_consents (static)', () => {
  const sql = readFileSync('supabase/migrations/0073_terms_consents.sql', 'utf8').replace(/\r\n/g, '\n').replace(/--[^\n]*/g, '');

  it('본인 기록만 읽고 직접 쓰기 권한은 주지 않는다', () => {
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/for select to authenticated using \(user_id = \(select auth\.uid\(\)\)\)/);
    expect(sql).toMatch(/revoke all on table public\.terms_consents from public, anon, authenticated, service_role/);
    expect(sql).not.toMatch(/grant[^;]*(insert|update|delete|all)[^;]*on table/i);
  });
  it('RPC는 authenticated만 실행하고 처음 동의 시각을 덮어쓰지 않는다', () => {
    expect(sql).toMatch(/revoke all on function public\.accept_terms\(text, text, boolean\) from public, anon, authenticated, service_role/);
    expect(sql).toMatch(/grant execute on function public\.accept_terms\(text, text, boolean\) to authenticated;/);
    expect(sql).toMatch(/on conflict \(user_id, terms_version, privacy_version\) do nothing/);
  });
});
