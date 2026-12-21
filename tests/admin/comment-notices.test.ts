import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

/*
 * 29-08 댓글 조치 알림. list_my_comment_notices / acknowledge_comment_notice RPC(0060)를
 * 메모리 fake로 흉내 낸다. 실제 DB 소유자 검사는 29-02 DB 테스트가 증명한다.
 */

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.client }));

import {
  acknowledgeCommentNotice, getAccountNotices, NOTICE_ACK_ERROR, NOTICE_ACK_LABEL, NOTICE_TITLE,
  type CommentNotice,
} from '../../lib/moderation/user-actions';
import { acknowledgeCommentNoticeAction, getAccountNoticesAction } from '../../lib/moderation/actions';
import { CommentNoticeItem, commentNoticeHeadline } from '../../components/moderation/account-notices';

const READER = '10000000-0000-4000-8000-000000000021';
const OTHER = '10000000-0000-4000-8000-000000000022';
const W1 = '90000000-0000-4000-8000-000000000001';
const N_HIDE = '91000000-0000-4000-8000-000000000001';
const N_SUSP = '91000000-0000-4000-8000-000000000002';
const N_PERM = '91000000-0000-4000-8000-000000000003';
const N_OTHER = '91000000-0000-4000-8000-000000000004';

type Row = Record<string, unknown>;
interface Db { notices: Row[]; failList: boolean; failAck: boolean; warnings: Row[]; acks: Set<string> }

function seed(): Db {
  const secret = {
    admin_action_id: 'secret-action', internal_reason: '내부 사유', reporter_id: 'secret-reporter', actor_id: 'secret-admin',
  };
  return {
    failList: false, failAck: false, acks: new Set(),
    warnings: [{ id: W1, kind: 'warning', public_reason: '경고 사유', created_at: '2026-12-01T00:00:00Z', user_id: READER }],
    notices: [
      { id: N_PERM, user_id: READER, kind: 'comment_permanent_suspension', public_reason: '영구 사유', ends_at: null, created_at: '2026-12-03T00:00:00Z', acknowledged_at: null, ...secret },
      { id: N_SUSP, user_id: READER, kind: 'comment_suspension', public_reason: '7일 사유', ends_at: '2026-12-20T00:00:00Z', created_at: '2026-12-02T00:00:00Z', acknowledged_at: null, ...secret },
      { id: N_HIDE, user_id: READER, kind: 'comment_hidden', public_reason: '숨김 사유', ends_at: null, created_at: '2026-12-01T00:00:00Z', acknowledged_at: null, ...secret },
      { id: N_OTHER, user_id: OTHER, kind: 'comment_hidden', public_reason: '타인', ends_at: null, created_at: '2026-12-01T00:00:00Z', acknowledged_at: null, ...secret },
    ],
  };
}

/** RPC가 돌려주는 모양(화이트리스트 컬럼)만 반환한다. 세션 사용자 행만, 미확인만, 최신순. */
function fakeClient(db: Db, session: string | null) {
  const rpc = vi.fn(async (name: string, args?: Row) => {
    if (name === 'get_write_access') return { data: { can_write: true, reason: 'ok', sanctioned_until: null }, error: null };
    if (name === 'list_my_comment_notices') {
      if (!session) return { data: null, error: { message: 'authentication_required' } };
      if (db.failList) return { data: null, error: { message: 'down' } };
      const rows = db.notices.filter((r) => r.user_id === session && r.acknowledged_at === null)
        .sort((a, b) => (String(a.created_at) < String(b.created_at) ? 1 : -1))
        .map((r) => ({ id: r.id, kind: r.kind, public_reason: r.public_reason, ends_at: r.ends_at, created_at: r.created_at }));
      return { data: rows, error: null };
    }
    if (name === 'acknowledge_comment_notice') {
      if (!session) return { data: null, error: { message: 'authentication_required' } };
      if (db.failAck) return { data: null, error: { message: 'connection reset' } };
      const row = db.notices.find((r) => r.id === args?.p_notice_id && r.user_id === session);
      if (!row) return { data: null, error: { message: 'notice_not_found' } };
      row.acknowledged_at ??= '2026-12-14T00:00:00Z';
      return { data: true, error: null };
    }
    if (name === 'acknowledge_warning') {
      db.acks.add(String(args?.p_sanction_id));
      return { data: true, error: null };
    }
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  });
  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    const run = async () => {
      if (table === 'user_sanctions') {
        return { data: db.warnings.filter((r) => r.user_id === session && filters.every((f) => f(r))), error: null };
      }
      if (table === 'warning_acknowledgements') {
        return { data: [...db.acks].map((id) => ({ sanction_id: id })), error: null };
      }
      return { data: [], error: null };
    };
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, v: unknown) => { filters.push((r) => r[col] === v); return builder; },
      is: () => builder,
      order: () => builder,
      limit: () => builder,
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => run().then(resolve, reject),
    };
    return builder;
  }
  return {
    from, rpc,
    auth: { getUser: async () => ({ data: { user: session ? { id: session } : null }, error: null }) },
  } as unknown as SupabaseClient & { rpc: typeof rpc };
}

let db: Db;
function useSession(userId: string | null) {
  h.client = fakeClient(db, userId);
  return h.client as SupabaseClient & { rpc: ReturnType<typeof vi.fn> };
}

beforeEach(() => { db = seed(); });

describe('댓글 조치 알림 조회 (data layer)', () => {
  it('숨김·댓글 정지·영구 정지와 경고가 각각 다음 접속에서 노출된다(오래된 순)', async () => {
    const result = await getAccountNotices(useSession(READER), { userId: READER });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.map((w) => w.id)).toEqual([W1]);
    expect(result.commentNotices.map((n) => n.kind)).toEqual([
      'comment_hidden', 'comment_suspension', 'comment_permanent_suspension',
    ]);
  });

  it('공개 사유·종류·종료·시각 외 필드가 DTO에 없다', async () => {
    const result = await getAccountNotices(useSession(READER), { userId: READER });
    if (!result.ok) throw new Error('expected ok');
    for (const notice of result.commentNotices) {
      expect(Object.keys(notice).sort()).toEqual(['createdAt', 'endsAt', 'id', 'kind', 'publicReason']);
    }
    const dump = JSON.stringify(result);
    for (const leak of ['secret-action', '내부 사유', 'secret-reporter', 'secret-admin']) expect(dump).not.toContain(leak);
    expect(result.commentNotices.find((n) => n.id === N_SUSP)).toEqual({
      id: N_SUSP, kind: 'comment_suspension', publicReason: '7일 사유',
      endsAt: '2026-12-20T00:00:00Z', createdAt: '2026-12-02T00:00:00Z',
    });
  });

  it('타인 알림은 보이지 않고 확인도 거부된다', async () => {
    const client = useSession(READER);
    const view = await getAccountNotices(client, { userId: READER });
    if (!view.ok) throw new Error('expected ok');
    expect(view.commentNotices.map((n) => n.id)).not.toContain(N_OTHER);
    const denied = await acknowledgeCommentNotice(client, { userId: READER, noticeId: N_OTHER });
    expect(denied).toEqual({ ok: false, code: 'not_found', error: NOTICE_ACK_ERROR });
    expect(db.notices.find((n) => n.id === N_OTHER)?.acknowledged_at).toBeNull();
  });

  it('확인하면 재접속에서 사라지고 원천 행은 남는다(멱등)', async () => {
    const client = useSession(READER);
    expect(await acknowledgeCommentNotice(client, { userId: READER, noticeId: N_HIDE })).toEqual({ ok: true });
    expect(await acknowledgeCommentNotice(client, { userId: READER, noticeId: N_HIDE })).toEqual({ ok: true });
    const view = await getAccountNotices(useSession(READER), { userId: READER });
    if (!view.ok) throw new Error('expected ok');
    expect(view.commentNotices.map((n) => n.id)).toEqual([N_SUSP, N_PERM]);
    expect(db.notices.some((n) => n.id === N_HIDE)).toBe(true);
  });

  it('경고 확인은 기존 acknowledge_warning 경로를 쓴다', async () => {
    const client = useSession(READER);
    await client.rpc('acknowledge_warning', { p_sanction_id: W1 });
    const view = await getAccountNotices(client, { userId: READER });
    if (!view.ok) throw new Error('expected ok');
    expect(view.warnings).toEqual([]);
    expect(view.commentNotices).toHaveLength(3);
  });

  it('알림 RPC가 실패해도 경고는 가려지지 않는다', async () => {
    db.failList = true;
    const view = await getAccountNotices(useSession(READER), { userId: READER });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.warnings).toHaveLength(1);
    expect(view.commentNotices).toEqual([]);
  });

  it('댓글 알림 RPC 실패는 commentNoticesError로 구분되고 정상 조회에는 플래그가 없다', async () => {
    const ok = await getAccountNotices(useSession(READER), { userId: READER });
    expect(ok.ok && 'commentNoticesError' in ok).toBe(false);
    db.failList = true;
    const failed = await getAccountNotices(useSession(READER), { userId: READER });
    expect(failed).toMatchObject({ ok: true, commentNotices: [], commentNoticesError: true });
    db.failList = false;
    const retried = await getAccountNotices(useSession(READER), { userId: READER });
    if (!retried.ok) throw new Error('expected ok');
    expect(retried.commentNotices).toHaveLength(3);
  });

  it('확인 실패·잘못된 입력·비로그인 오류 코드', async () => {
    db.failAck = true;
    const client = useSession(READER);
    expect(await acknowledgeCommentNotice(client, { userId: READER, noticeId: N_HIDE }))
      .toEqual({ ok: false, code: 'unavailable', error: NOTICE_ACK_ERROR });
    expect(await acknowledgeCommentNotice(client, { userId: READER, noticeId: 'bad' }))
      .toEqual({ ok: false, code: 'not_found', error: NOTICE_ACK_ERROR });
    expect(await acknowledgeCommentNotice(client, { userId: 'bad', noticeId: N_HIDE }))
      .toEqual({ ok: false, code: 'unauthenticated', error: NOTICE_ACK_ERROR });
  });

  it('서버 액션은 세션 사용자만 쓴다(비로그인 거부, 인자 사용자 무시)', async () => {
    useSession(null);
    expect(await getAccountNoticesAction()).toEqual({ ok: false, code: 'unauthenticated' });
    expect(await acknowledgeCommentNoticeAction(N_HIDE)).toMatchObject({ ok: false, code: 'unauthenticated' });
    useSession(OTHER);
    expect(await acknowledgeCommentNoticeAction(N_HIDE)).toMatchObject({ ok: false, code: 'not_found' });
    expect(db.notices.find((n) => n.id === N_HIDE)?.acknowledged_at).toBeNull();
  });
});

const notice = (over: Partial<CommentNotice>): CommentNotice => ({
  id: N_HIDE, kind: 'comment_hidden', publicReason: '공개 사유 본문', endsAt: null, createdAt: '2026-12-01T00:00:00Z', ...over,
});

describe('댓글 조치 알림 UI (account-notices)', () => {
  it('headline: 숨김·기간·영구 문구를 구분한다', () => {
    expect(commentNoticeHeadline({ kind: 'comment_hidden', endsAt: null })).toContain('숨겨졌어요');
    expect(commentNoticeHeadline({ kind: 'comment_suspension', endsAt: '2026-12-20T00:00:00Z' }, () => 'T', Date.parse('2026-12-01T00:00:00Z')))
      .toBe('댓글 작성이 제한된 계정이에요 (T 까지)');
    expect(commentNoticeHeadline({ kind: 'comment_permanent_suspension', endsAt: null }))
      .toBe('댓글 작성이 제한된 계정이에요');
  });

  it('headline: 이미 만료된 기간제 정지는 지난 조치로 표시한다', () => {
    const now = Date.parse('2026-12-21T00:00:00Z');
    expect(commentNoticeHeadline({ kind: 'comment_suspension', endsAt: '2026-12-20T00:00:00Z' }, () => 'T', now))
      .toBe('T 까지 댓글 작성이 제한됐었어요');
    expect(commentNoticeHeadline({ kind: 'comment_suspension', endsAt: '2026-12-22T00:00:00Z' }, () => 'T', now))
      .toBe('댓글 작성이 제한된 계정이에요 (T 까지)');
  });

  it('공개 사유·운영 알림 제목·확인했습니다·aria-live를 렌더하고 내부 값은 DOM에 없다', () => {
    const html = renderToStaticMarkup(createElement(CommentNoticeItem, { notice: notice({}), onAcknowledged: () => {} }));
    expect(html).toContain(NOTICE_TITLE);
    expect(html).toContain('공개 사유 본문');
    expect(html).toContain(NOTICE_ACK_LABEL);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-notice-kind="comment_hidden"');
    for (const leak of ['secret', '내부 사유', 'reporter', 'admin']) expect(html).not.toContain(leak);
  });

  it('정지는 종료 시각이, 영구 정지는 시각 없이 표시된다', () => {
    const timed = renderToStaticMarkup(createElement(CommentNoticeItem, {
      notice: notice({ kind: 'comment_suspension', endsAt: '2099-12-20T00:00:00Z' }), onAcknowledged: () => {},
    }));
    expect(timed).toContain('댓글 작성이 제한된 계정이에요 (');
    expect(timed).toContain('까지)');
    const perm = renderToStaticMarkup(createElement(CommentNoticeItem, {
      notice: notice({ kind: 'comment_permanent_suspension' }), onAcknowledged: () => {},
    }));
    expect(perm).toContain('댓글 작성이 제한된 계정이에요');
    expect(perm).not.toContain('까지)');
  });
});
