/**
 * 29-07 (CMT-06): 작품별 댓글 허용 설정 액션·컴포넌트·섹션 순서 단위 테스트(mock, DB 접속 없음).
 */
import { readFileSync } from 'node:fs';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  checkWriteAccess: vi.fn(),
  revalidatePath: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  updatePayloads: [] as Array<Record<string, unknown>>,
  eqCalls: [] as Array<[string, unknown]>,
  isCalls: [] as Array<[string, unknown]>,
  result: { data: { id: 'work-1', comments_enabled: false } as unknown, error: null as unknown },
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: (table: string) => {
      expect(table).toBe('works');
      const chain = {
        update: (payload: Record<string, unknown>) => {
          mocks.updatePayloads.push(payload);
          return chain;
        },
        select: () => chain,
        eq: (c: string, v: unknown) => {
          mocks.eqCalls.push([c, v]);
          return chain;
        },
        is: (c: string, v: unknown) => {
          mocks.isCalls.push([c, v]);
          return chain;
        },
        maybeSingle: async () => mocks.result,
      };
      return chain;
    },
  }),
}));
vi.mock('@/lib/auth/write-access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/write-access')>();
  return { ...actual, checkWriteAccess: mocks.checkWriteAccess };
});

import { setWorkCommentsEnabledAction } from '@/app/studio/[workId]/comment-settings-actions';
import { SETTINGS_SECTIONS } from '@/app/studio/[workId]/settings/sections';
import {
  WORK_COMMENT_COPY,
  WorkCommentSetting,
  createWorkCommentController,
  resolveConfirmFocus,
} from '@/components/studio/work-comment-setting';

const WORK_ID = 'work-1';
const OWNER_ID = 'owner-1';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updatePayloads.length = 0;
  mocks.eqCalls.length = 0;
  mocks.isCalls.length = 0;
  mocks.getUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });
  mocks.checkWriteAccess.mockResolvedValue({ ok: true });
  mocks.result = { data: { id: WORK_ID, comments_enabled: false }, error: null };
});

describe('setWorkCommentsEnabledAction (task 07-01)', () => {
  it('updates only comments_enabled for the session owner and returns the DB value', async () => {
    const res = await setWorkCommentsEnabledAction(WORK_ID, false);
    expect(res).toEqual({ ok: true, commentsEnabled: false });
    expect(mocks.updatePayloads).toEqual([{ comments_enabled: false }]);
    expect(mocks.eqCalls).toEqual([
      ['id', WORK_ID],
      ['owner_id', OWNER_ID],
    ]);
    expect(mocks.isCalls).toEqual([['deleted_at', null]]);
  });

  it('returns the actual DB value even when it differs from the request', async () => {
    mocks.result = { data: { id: WORK_ID, comments_enabled: true }, error: null };
    expect(await setWorkCommentsEnabledAction(WORK_ID, false)).toEqual({ ok: true, commentsEnabled: true });
  });

  it('revalidates settings, studio home and chapter viewer paths on success', async () => {
    await setWorkCommentsEnabledAction(WORK_ID, false);
    const calls = mocks.revalidatePath.mock.calls;
    expect(calls).toContainEqual([`/studio/${WORK_ID}/settings`]);
    expect(calls).toContainEqual([`/studio/${WORK_ID}`]);
    expect(calls).toContainEqual(['/works/[workId]/chapters/[chapterId]', 'page']);
  });

  it('rejects anonymous callers without touching the DB', async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const res = await setWorkCommentsEnabledAction(WORK_ID, false);
    expect(res).toMatchObject({ ok: false, code: 'unauthenticated' });
    expect(mocks.updatePayloads).toHaveLength(0);
  });

  it('rejects suspended accounts before updating', async () => {
    mocks.checkWriteAccess.mockResolvedValueOnce({
      ok: false,
      code: 'write_suspended',
      error: 'x',
      permanent: false,
      sanctionedUntil: null,
    });
    const res = await setWorkCommentsEnabledAction(WORK_ID, false);
    expect(res).toMatchObject({ ok: false, code: 'write_suspended' });
    expect(mocks.updatePayloads).toHaveLength(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('treats another owner\'s work (no matching row) as forbidden and does not revalidate', async () => {
    mocks.result = { data: null, error: null };
    const res = await setWorkCommentsEnabledAction('other-work', true);
    expect(res).toMatchObject({ ok: false, code: 'forbidden' });
    expect(mocks.eqCalls).toContainEqual(['owner_id', OWNER_ID]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('fails closed on DB errors and non-boolean input', async () => {
    mocks.result = { data: null, error: { message: 'boom' } };
    expect(await setWorkCommentsEnabledAction(WORK_ID, true)).toMatchObject({ ok: false, code: 'update_failed' });
    expect(await setWorkCommentsEnabledAction(WORK_ID, 'yes' as unknown as boolean)).toMatchObject({
      ok: false,
      code: 'invalid_input',
    });
  });
});

describe('WorkCommentSetting (task 07-02)', () => {
  it('renders the current value with aria-pressed and no confirmation initially', () => {
    const on = renderToStaticMarkup(createElement(WorkCommentSetting, { workId: WORK_ID, initialEnabled: true }));
    expect(on).toContain(WORK_COMMENT_COPY.legend);
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain(WORK_COMMENT_COPY.stateOn);
    expect(on).not.toContain(WORK_COMMENT_COPY.closeConfirm);
    const off = renderToStaticMarkup(createElement(WorkCommentSetting, { workId: WORK_ID, initialEnabled: false }));
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain(WORK_COMMENT_COPY.stateOff);
  });

  it('uses the UI-SPEC confirmation text exactly', () => {
    expect(WORK_COMMENT_COPY.closeConfirm).toBe(
      '독자가 이 작품에 댓글을 쓸 수 없게 돼요. 기존 댓글은 읽기 전용으로 남아요.',
    );
  });

  it('asks for confirmation before closing and does not save until confirmed', async () => {
    const saveAction = vi.fn().mockResolvedValue({ ok: true, commentsEnabled: false });
    const c = createWorkCommentController({ workId: WORK_ID, saveAction, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    await c.toggle();
    expect(c.getState()).toEqual({ enabled: true, saving: false, confirming: true });
    expect(saveAction).not.toHaveBeenCalled();
    c.cancelClose();
    expect(c.getState().confirming).toBe(false);
    await c.toggle();
    await c.confirmClose();
    expect(saveAction).toHaveBeenCalledWith(WORK_ID, false);
    expect(c.getState()).toEqual({ enabled: false, saving: false, confirming: false });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(WORK_COMMENT_COPY.saveSuccessOff);
  });

  it('opens immediately without confirmation and syncs to the server value', async () => {
    const saveAction = vi.fn().mockResolvedValue({ ok: true, commentsEnabled: true });
    const c = createWorkCommentController({ workId: WORK_ID, initialEnabled: false, saveAction, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    await c.toggle();
    expect(saveAction).toHaveBeenCalledWith(WORK_ID, true);
    expect(c.getState().enabled).toBe(true);
  });

  it('reverts to the original value on failure or thrown error and reports pending', async () => {
    let release: (v: unknown) => void = () => {};
    const slow = vi.fn(() => new Promise((r) => { release = r; }));
    const c = createWorkCommentController({ workId: WORK_ID, initialEnabled: false, saveAction: slow as never, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    const p = c.toggle();
    expect(c.getState().saving).toBe(true);
    await c.toggle(); // 저장 중 재진입 무시
    expect(slow).toHaveBeenCalledTimes(1);
    release({ ok: false, code: 'forbidden', error: 'x' });
    await p;
    expect(c.getState()).toEqual({ enabled: false, saving: false, confirming: false });
    expect(mocks.toastError).toHaveBeenCalledWith(WORK_COMMENT_COPY.saveError);

    const thrower = createWorkCommentController({ workId: WORK_ID, saveAction: async () => { throw new Error('net'); }, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    await thrower.toggle();
    await thrower.confirmClose();
    expect(thrower.getState()).toEqual({ enabled: true, saving: false, confirming: false });
  });

  it('registers 댓글 허용 right after 연재 상태 and 태그', () => {
    const keys = SETTINGS_SECTIONS.map((s) => s.key);
    expect(keys.slice(keys.indexOf('serial-status'), keys.indexOf('work-comments') + 1)).toEqual(['serial-status', 'work-tags', 'work-comments']);
    const html = renderToStaticMarkup(
      createElement(Fragment, null, SETTINGS_SECTIONS[keys.indexOf('work-comments')]?.render({
      title: '작품', genre: null, penName: null, coverImageUrl: null, coverRemovedReason: null, ageRating: null, workId: WORK_ID, serialStatus: 'ongoing', tags: [], commentsEnabled: false })),
    );
    expect(html).toContain(WORK_COMMENT_COPY.stateOff);
    const pageSource = readFileSync('app/studio/[workId]/settings/page.tsx', 'utf8');
    expect(pageSource).toContain('commentsEnabled');
  });
});

describe('focus and prop sync (cross-check fixes)', () => {
  it('moves focus into the confirm panel on open and back to the toggle on close', () => {
    expect(resolveConfirmFocus(false, true)).toBe('cancel');
    expect(resolveConfirmFocus(true, false)).toBe('toggle');
    expect(resolveConfirmFocus(false, false)).toBeNull();
    expect(resolveConfirmFocus(true, true)).toBeNull();
  });

  it('cancelClose (Esc/cancel) closes the panel without saving', async () => {
    const saveAction = vi.fn();
    const c = createWorkCommentController({ workId: WORK_ID, saveAction, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    await c.toggle();
    expect(c.getState().confirming).toBe(true);
    c.cancelClose();
    expect(c.getState()).toEqual({ enabled: true, saving: false, confirming: false });
    expect(saveAction).not.toHaveBeenCalled();
  });

  it('sync applies a refreshed server value but never overwrites pending or confirming state', async () => {
    let release: (v: unknown) => void = () => {};
    const slow = vi.fn(() => new Promise((r) => { release = r; }));
    const c = createWorkCommentController({ workId: WORK_ID, initialEnabled: false, saveAction: slow as never, notify: { success: mocks.toastSuccess, error: mocks.toastError } });
    c.sync(true);
    expect(c.getState().enabled).toBe(true);
    c.sync(false);
    expect(c.getState().enabled).toBe(false);
    const p = c.toggle();
    c.sync(true); // 저장 중에는 무시
    expect(c.getState().enabled).toBe(false);
    release({ ok: true, commentsEnabled: true });
    await p;
    expect(c.getState().enabled).toBe(true);
    await c.toggle(); // 확인 중
    c.sync(false);
    expect(c.getState()).toEqual({ enabled: true, saving: false, confirming: true });
  });
});
