import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFailure, INPUT_TOO_LONG_MESSAGE, type DbErrorLike } from '../../lib/errors/db-failure';
import { WRITE_FORBIDDEN_MESSAGE, WRITE_SUSPENDED_MESSAGE } from '../../lib/auth/write-access';
import { upgradeToWriter } from '../../lib/auth/writer';
import {
  createChapter, publishChapter, reorderChapters, saveChapterContent, unpublishChapter, VERIFICATION_REQUIRED_PAID_MESSAGE,
} from '../../lib/chapters/actions';
import {
  copyTemplateFile, createFolder, createNode, deleteNode, FRIENDLY_LOCKED_TEMPLATE, moveKbNode, moveTemplateFile,
  renameNode, saveNodeContent,
} from '../../lib/kb/actions';
import { submitReport } from '../../lib/reader/reports';
import { createWork } from '../../lib/works/actions';

const OWNER = '11111111-1111-4111-8111-111111111111';
const WORK = '22222222-2222-4222-8222-222222222222';
const CHAPTER = '33333333-3333-4333-8333-333333333333';
const RAW = 'duplicate relation "secret_table" exploded in PL/pgSQL function';

type Row = Record<string, unknown>;
type Error = DbErrorLike & { details?: string; hint?: string };

/** Reads resolve from `rows` by id (or the first row); every write and non-access RPC fails with `error`. */
function failingClient(error: Error, rows: Row[] = []): SupabaseClient {
  const from = () => {
    let write = false;
    const filters: [string, unknown][] = [];
    const settle = (single: boolean) => {
      if (write) return { data: null, error };
      const found = rows.filter((row) => filters.every(([key, value]) => !(key in row) || row[key] === value));
      return { data: single ? found[0] ?? null : found, error: null };
    };
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'is', 'in', 'order']) chain[name] = () => chain;
    for (const name of ['insert', 'update', 'delete']) chain[name] = () => { write = true; return chain; };
    chain.eq = (key: string, value: unknown) => { filters.push([key, value]); return chain; };
    chain.single = chain.maybeSingle = async () => settle(true);
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(settle(false)).then(resolve);
    return chain;
  };
  const rpc = async (name: string) => name === 'get_write_access'
    ? { data: { can_write: true, reason: 'ok' }, error: null } : { data: null, error };
  return { from, rpc } as unknown as SupabaseClient;
}

const base = { owner_id: OWNER, work_id: WORK, scope: 'work', is_locked: false, updated_at: null };
const kbRows: Row[] = [
  { ...base, id: 'folder', parent_id: null, node_type: 'folder', category: '인물', name: '인물' },
  { ...base, id: 'folder2', parent_id: 'folder', node_type: 'folder', category: '인물', name: '조연' },
  { ...base, id: 'doc', parent_id: 'folder', node_type: 'file', category: '인물', name: '주인공', content: '' },
  { ...base, id: 'troot', parent_id: null, node_type: 'folder', category: 'template', name: 'template' },
  { ...base, id: 'tcat', parent_id: 'troot', node_type: 'folder', category: 'template', name: '인물' },
  { ...base, id: 'tcat2', parent_id: 'troot', node_type: 'folder', category: 'template', name: '장소' },
  { ...base, id: 'tfile', parent_id: 'tcat', node_type: 'file', category: 'template', name: '내 양식', content: '' },
];
const chapterRows: Row[] = [{ id: CHAPTER, updated_at: null }, { id: WORK }];

const kb = {
  createNode: (e: Error) => createNode(failingClient(e, kbRows), {
    ownerId: OWNER, workId: WORK, parentId: 'folder', category: '인물', nodeType: 'file', name: '새 문서', initialContent: '본문',
  }),
  createFolder: (e: Error) => createFolder(failingClient(e, kbRows), { ownerId: OWNER, workId: WORK, scope: 'work', parentId: null, name: '새 폴더' }),
  renameNode: (e: Error) => renameNode(failingClient(e, kbRows), { ownerId: OWNER, nodeId: 'doc', name: '새 이름' }),
  deleteNode: (e: Error) => deleteNode(failingClient(e, kbRows), { ownerId: OWNER, nodeId: 'doc' }),
  saveNodeContent: (e: Error) => saveNodeContent(failingClient(e, kbRows), { ownerId: OWNER, nodeId: 'doc', content: '원고' }),
  moveKbNode: (e: Error) => moveKbNode(failingClient(e, kbRows), { ownerId: OWNER, workId: WORK, nodeId: 'doc', targetParentId: 'folder2' }),
  moveTemplateFile: (e: Error) => moveTemplateFile(failingClient(e, kbRows), { ownerId: OWNER, nodeId: 'tfile', targetCategoryFolderId: 'tcat2' }),
  copyTemplateFile: (e: Error) => copyTemplateFile(failingClient(e, kbRows), { ownerId: OWNER, workId: WORK, nodeId: 'tfile', name: '사본' }),
};
const publish = (e: Error, priceTier: number | null = null) =>
  publishChapter(failingClient(e, chapterRows), { ownerId: OWNER, chapterId: CHAPTER, priceTier });
const report = (e: Error) => submitReport(failingClient(e), {
  reporterId: OWNER, workId: WORK, chapterId: null, reasonCategory: '스팸/광고', detail: null,
});
const upgrade = (e: Error) => upgradeToWriter(failingClient(e), { userId: OWNER, penName: '새필명' });

const every: Record<string, (e: Error) => Promise<{ ok: boolean; error?: string; code?: string }>> = {
  ...kb,
  createChapter: (e) => createChapter(failingClient(e, chapterRows), { ownerId: OWNER, workId: WORK, title: '1화' }),
  saveChapterContent: (e) => saveChapterContent(failingClient(e, chapterRows), { ownerId: OWNER, chapterId: CHAPTER, content: '원고' }),
  publishChapter: publish,
  unpublishChapter: (e) => unpublishChapter(failingClient(e, chapterRows), { ownerId: OWNER, chapterId: CHAPTER }),
  reorderChapters: (e) => reorderChapters(failingClient(e, chapterRows), { ownerId: OWNER, workId: WORK, orderedIds: [CHAPTER] }),
  createWork: (e) => createWork(failingClient(e), { ownerId: OWNER, ageRating: 'all', title: '작품' }),
  submitReport: report,
  upgradeToWriter: upgrade,
};

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { log.mockRestore(); });

describe('A-15: DB errors never reach the user as raw text', () => {
  describe.each(Object.entries(every))('%s', (_name, run) => {
    it('shows Korean copy for an unknown error and logs the original once', async () => {
      const result = await run({ code: 'XX000', message: RAW, details: 'row: 원고 본문', hint: 'a@b.c' });
      expect(result.ok).toBe(false);
      // Reaching the write proves the copy comes from the DB failure, not an earlier check.
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][1]).toEqual({ code: 'XX000', message: RAW });
      expect(result.error).toMatch(/못했어요\. 잠시 후 다시 시도해 ?주세요\.$/);
      expect(result.error).not.toMatch(/[A-Za-z]/);
    });
    it('explains a suspended account and a refused permission', async () => {
      expect(await run({ code: 'P0001', message: 'write_access_denied' }))
        .toMatchObject({ ok: false, error: WRITE_SUSPENDED_MESSAGE, code: 'write_suspended' });
      expect(await run({ code: '42501', message: 'new row violates row-level security policy for table "x"' }))
        .toMatchObject({ ok: false, error: WRITE_FORBIDDEN_MESSAGE, code: 'write_forbidden' });
    });
  });
});

describe('causes with their own copy', () => {
  it('paid publish without identity check keeps the signal the screen uses', async () => {
    expect(await publish({ code: '42501', message: 'verification_required_for_paid' }, 30))
      .toEqual({ ok: false, error: VERIFICATION_REQUIRED_PAID_MESSAGE, verificationRequired: true });
  });
  it.each(['createNode', 'createFolder', 'renameNode'] as const)('%s: duplicate and too long names', async (name) => {
    expect((await kb[name]({ code: '23505', message: RAW })).error).toContain('이미 같은 이름');
    expect((await kb[name]({ code: '54000', message: 'index row size 3000 exceeds btree maximum' })).error).toBe(INPUT_TOO_LONG_MESSAGE);
  });
  it.each(['renameNode', 'deleteNode', 'saveNodeContent'] as const)('%s: locked, confirmed and inherited documents', async (name) => {
    expect((await kb[name]({ message: 'locked_node_immutable' })).error)
      .toBe(name === 'saveNodeContent' ? FRIENDLY_LOCKED_TEMPLATE : '기본 폴더는 이름을 바꾸거나 삭제할 수 없어요.');
    expect((await kb[name]({ message: 'world_branch_confirmed_immutable' })).error).toBe('확정한 가지의 설정은 바꿀 수 없어요.');
    expect((await kb[name]({ message: 'world_branch_inherited_immutable' })).error).toContain('이어받은 설정은');
  });
  it('refuses a settings document inside a chapter folder', async () => {
    expect((await kb.createNode({ message: 'chapter_folder_no_kb_files' })).error).toBe('회차 폴더 안에는 설정 문서를 넣을 수 없어요.');
  });
  it('report on a removed work', async () => {
    expect((await report({ code: '23503', message: RAW })).error).toBe('신고할 작품이나 회차를 찾을 수 없어요.');
  });
  it('writer upgrade keeps the codes /write/start puts in the URL', async () => {
    expect((await upgrade({ code: '23505', message: RAW })).code).toBe('pen_name_taken');
    expect((await upgrade({ code: '23514', message: 'pen_name_invalid_length' })).code).toBe('pen_name_length');
    expect((await upgrade({ code: 'XX000', message: RAW })).code).toBe('failed');
  });
});

describe('dbFailure log', () => {
  it('drops quoted input from data-exception messages', () => {
    dbFailure('t', { code: '22P02', message: 'invalid input syntax for type uuid: "a@b.c"' }, 'x');
    expect(JSON.stringify(log.mock.calls)).not.toContain('a@b.c');
  });
  it('falls back without an error object and logs nothing', () => {
    expect(dbFailure('t', null, '기본 안내')).toEqual({ ok: false, error: '기본 안내' });
    expect(log).not.toHaveBeenCalled();
  });
});
