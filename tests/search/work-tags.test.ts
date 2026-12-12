/**
 * 27-05: 작품 태그 전체 교체 액션과 WorkTagsField 순수 로직 (mock only).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  checkWriteAccess: vi.fn(),
  getWork: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));
vi.mock('@/lib/auth/write-access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/write-access')>();
  return { ...actual, checkWriteAccess: mocks.checkWriteAccess };
});
vi.mock('@/lib/works/actions', () => ({ getWork: mocks.getWork }));

import { replaceWorkTags, updateWorkTagsAction } from '@/app/studio/[workId]/search-tag-actions';
import { addTagToList, errorAfterSave, isSameTagList } from '@/components/studio/work-tags-field';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const supabase = { rpc: mocks.rpc } as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkWriteAccess.mockResolvedValue({ ok: true });
  mocks.getWork.mockResolvedValue({ id: 'w1', owner_id: OWNER });
  mocks.rpc.mockImplementation(async (_n: string, args: { p_tags: string[] }) => ({
    data: args.p_tags,
    error: null,
  }));
  mocks.getUser.mockResolvedValue({ data: { user: { id: OWNER } }, error: null });
});

describe('replaceWorkTags', () => {
  it('normalizes, dedupes and replaces atomically via RPC, then revalidates', async () => {
    const result = await replaceWorkTags(supabase, {
      ownerId: OWNER,
      workId: 'w1',
      tags: ['#회귀', 'Seogo', '회귀', 'seogo'],
    });
    expect(result).toEqual({ ok: true, tags: ['회귀', 'seogo'] });
    expect(mocks.rpc).toHaveBeenCalledWith('replace_work_tags', {
      p_work_id: 'w1',
      p_tags: ['회귀', 'seogo'],
    });
    const paths = mocks.revalidatePath.mock.calls.map((c) => c[0]);
    expect(paths).toContain('/studio/w1/settings');
    expect(paths).toContain('/search');
  });

  it('allows saving an empty list', async () => {
    const result = await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: [] });
    expect(result).toEqual({ ok: true, tags: [] });
    expect(mocks.rpc).toHaveBeenCalledWith('replace_work_tags', { p_work_id: 'w1', p_tags: [] });
  });

  it('rejects other authors works without calling the RPC', async () => {
    mocks.getWork.mockResolvedValue({ id: 'w1', owner_id: OTHER });
    const result = await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ['a'] });
    expect(result).toMatchObject({ ok: false, code: 'forbidden' });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.getWork.mockResolvedValue(null);
    expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ['a'] })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects 11 tags, symbols, inner spaces and 21 chars before touching the DB', async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: eleven })).toMatchObject({
      ok: false,
      code: 'too_many_tags',
    });
    for (const bad of ['a b', 'a!', '😀', 'x'.repeat(21), '', '#']) {
      expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: [bad] })).toMatchObject({
        ok: false,
        code: 'invalid_tag',
      });
    }
    expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: 'x' })).toMatchObject({
      ok: false,
      code: 'invalid_input',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('accepts exactly 10 unique tags', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ten })).toMatchObject({ ok: true });
  });

  it('returns a structured failure and does not revalidate when the RPC fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'too_many_tags' } });
    const result = await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ['a'] });
    expect(result).toMatchObject({ ok: false, code: 'save_failed' });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    mocks.rpc.mockRejectedValue(new Error('boom'));
    expect(await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ['a'] })).toMatchObject({
      ok: false,
      code: 'save_failed',
    });
  });

  it('propagates write access denial', async () => {
    mocks.checkWriteAccess.mockResolvedValue({ ok: false, code: 'write_suspended', error: 'denied' });
    const result = await replaceWorkTags(supabase, { ownerId: OWNER, workId: 'w1', tags: ['a'] });
    expect(result).toMatchObject({ ok: false, code: 'write_suspended' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('updateWorkTagsAction', () => {
  it('uses the session user and refuses unauthenticated callers', async () => {
    await updateWorkTagsAction('w1', ['a']);
    expect(mocks.getWork).toHaveBeenCalledWith(expect.anything(), { ownerId: OWNER, workId: 'w1' });
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await updateWorkTagsAction('w1', ['a'])).toMatchObject({ ok: false, code: 'unauthenticated' });
  });
});

describe('addTagToList (UI rules)', () => {
  it('adds a normalized tag, stripping # and lowercasing', () => {
    expect(addTagToList([], '#Seogo')).toEqual({ ok: true, tags: ['seogo'] });
  });
  it('reports duplicate, symbol/space, length and count errors with UI-SPEC copy', () => {
    expect(addTagToList(['a'], 'A')).toMatchObject({ ok: false, error: '이미 추가한 태그예요.' });
    expect(addTagToList([], 'a b')).toMatchObject({ ok: false, error: '태그에는 공백과 기호를 쓸 수 없어요.' });
    expect(addTagToList([], 'a!')).toMatchObject({ ok: false, error: '태그에는 공백과 기호를 쓸 수 없어요.' });
    expect(addTagToList([], 'x'.repeat(21))).toMatchObject({ ok: false, error: '태그는 1~20자로 입력해 주세요.' });
    expect(addTagToList([], '  #  ')).toMatchObject({ ok: false, error: '태그는 1~20자로 입력해 주세요.' });
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(addTagToList(ten, 'extra')).toMatchObject({ ok: false, error: '태그는 최대 10개까지 추가할 수 있어요.' });
  });
});

describe('isSameTagList', () => {
  it('compares order-sensitively', () => {
    expect(isSameTagList(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(isSameTagList(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(isSameTagList(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('errorAfterSave (BUG-02)', () => {
  it('clears a stale input error after a successful save and keeps it after a failure', () => {
    expect(errorAfterSave(true, '이미 추가한 태그예요.')).toBeNull();
    expect(errorAfterSave(false, '이미 추가한 태그예요.')).toBe('이미 추가한 태그예요.');
    expect(errorAfterSave(true, null)).toBeNull();
  });
});
