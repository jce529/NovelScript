/**
 * BUG-06 (Phase 14 5.14): an editor tab opened before a proposal was accepted (or reverted, or before
 * another tab saved) must not silently overwrite the newer body. Server half: saveChapterContent /
 * saveNodeContent with a base; client half: performSave's conflict outcome.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashContent } from '@/lib/proposals/hash';

vi.mock('@/lib/auth/write-access', () => ({
  checkWriteAccess: async () => ({ ok: true }),
  writeDenial: () => ({ ok: false, error: 'denied' }),
}));

type Row = Record<string, unknown> & { id: string; content: string | null; updated_at: string | null };
const db: { chapters: Row[]; kb_nodes: Row[]; beforeUpdate: (() => void) | null } = { chapters: [], kb_nodes: [], beforeUpdate: null };

vi.mock('@/lib/access/actions', () => ({
  readChapterContent: async (_s: unknown, id: string) => db.chapters.find((r) => r.id === id)?.content ?? null,
  getChapterAccessState: async () => null,
}));

const { saveChapterContent } = await import('@/lib/chapters/actions');
const { saveNodeContent } = await import('@/lib/kb/actions');
const { parseSaveBase } = await import('@/lib/studio/save-conflict');
const { performSave, SAVE_CONFLICT_COPY } = await import('@/lib/studio/editor-session');
const { createEditorState, editorReducer, selectSaveStatus } = await import('@/lib/studio/editor-state');

/** Minimal PostgREST-like builder: equality / is filters on plain columns, embedded filters ignored. */
function fakeClient() {
  return {
    from(table: 'chapters' | 'kb_nodes') {
      const filters: [string, unknown][] = [];
      let patch: Record<string, unknown> | null = null;
      const match = () => db[table].filter((row) => filters.every(([col, v]) => col.includes('.') || (row[col] ?? null) === v));
      const builder = {
        select: () => builder,
        update: (p: Record<string, unknown>) => { patch = p; return builder; },
        eq: (col: string, v: unknown) => { filters.push([col, v]); return builder; },
        is: (col: string, v: unknown) => { filters.push([col, v]); return builder; },
        maybeSingle: async () => {
          if (patch) {
            db.beforeUpdate?.();
            const [row] = match();
            if (!row) return { data: null, error: null };
            Object.assign(row, patch);
            return { data: { id: row.id }, error: null };
          }
          const [row] = match();
          return { data: row ?? null, error: null };
        },
      };
      return builder;
    },
  } as never;
}

const OWNER = 'owner-1';
const T0 = '2026-12-13T05:00:00.000001+00:00';

beforeEach(() => {
  db.beforeUpdate = null;
  db.chapters = [{ id: 'c1', content: '원문', updated_at: T0, deleted_at: null }];
  db.kb_nodes = [{ id: 'n1', content: '설정 원문', updated_at: T0, owner_id: OWNER, deleted_at: null, category: 'character', node_type: 'file', is_locked: false }];
});

describe('saveChapterContent with a base (BUG-06)', () => {
  it('saves when the stored body is still the base', async () => {
    const result = await saveChapterContent(fakeClient(), { ownerId: OWNER, chapterId: 'c1', content: '원문+수정', base: { content: '원문' } });
    expect(result).toMatchObject({ ok: true });
    expect(db.chapters[0].content).toBe('원문+수정');
  });

  it('refuses with a conflict after a proposal was accepted elsewhere (5.14), keeping the accepted body', async () => {
    db.chapters[0].content = '원문+수락한 제안';
    const result = await saveChapterContent(fakeClient(), { ownerId: OWNER, chapterId: 'c1', content: '원문+STALE-EDIT', base: { content: '원문' } });
    expect(result).toMatchObject({ ok: false, conflict: true, currentHash: hashContent('원문+수락한 제안') });
    expect(db.chapters[0].content).toBe('원문+수락한 제안');
  });

  it('overwrites deliberately with the conflict answer hash', async () => {
    db.chapters[0].content = '원문+수락한 제안';
    const result = await saveChapterContent(fakeClient(), { ownerId: OWNER, chapterId: 'c1', content: '내 내용', base: { hash: hashContent('원문+수락한 제안') } });
    expect(result).toMatchObject({ ok: true });
    expect(db.chapters[0].content).toBe('내 내용');
  });

  it('a change landing between the check and the write is a conflict, not an overwrite', async () => {
    db.beforeUpdate = () => { Object.assign(db.chapters[0], { content: '그 사이 수락', updated_at: '2026-12-13T05:00:01+00:00' }); };
    const result = await saveChapterContent(fakeClient(), { ownerId: OWNER, chapterId: 'c1', content: '내 내용', base: { content: '원문' } });
    expect(result).toMatchObject({ ok: false, conflict: true, currentHash: hashContent('그 사이 수락') });
    expect(db.chapters[0].content).toBe('그 사이 수락');
  });
});

describe('saveNodeContent with a base (BUG-06)', () => {
  it('saves when the stored body is still the base', async () => {
    const result = await saveNodeContent(fakeClient(), { ownerId: OWNER, nodeId: 'n1', content: '새 설정', base: { content: '설정 원문' } });
    expect(result).toMatchObject({ ok: true, nodeId: 'n1' });
    expect(db.kb_nodes[0].content).toBe('새 설정');
  });

  it('refuses with a conflict after a 수정안 was accepted elsewhere', async () => {
    db.kb_nodes[0].content = '수락한 수정안';
    const result = await saveNodeContent(fakeClient(), { ownerId: OWNER, nodeId: 'n1', content: '낡은 탭', base: { content: '설정 원문' } });
    expect(result).toMatchObject({ ok: false, conflict: true, currentHash: hashContent('수락한 수정안') });
    expect(db.kb_nodes[0].content).toBe('수락한 수정안');
  });

  it('a rename (updated_at bumped, body unchanged) is not a conflict', async () => {
    db.kb_nodes[0].updated_at = '2026-12-13T06:00:00+00:00';
    const result = await saveNodeContent(fakeClient(), { ownerId: OWNER, nodeId: 'n1', content: '새 설정', base: { content: '설정 원문' } });
    expect(result).toMatchObject({ ok: true });
  });

  it('a change landing between the check and the write is a conflict', async () => {
    db.beforeUpdate = () => { Object.assign(db.kb_nodes[0], { content: '그 사이 되돌림', updated_at: '2026-12-13T05:00:02+00:00' }); };
    const result = await saveNodeContent(fakeClient(), { ownerId: OWNER, nodeId: 'n1', content: '낡은 탭', base: { content: '설정 원문' } });
    expect(result).toMatchObject({ ok: false, conflict: true, currentHash: hashContent('그 사이 되돌림') });
    expect(db.kb_nodes[0].content).toBe('그 사이 되돌림');
  });
});

describe('parseSaveBase', () => {
  it('accepts only { content } or a 64-hex { hash }', () => {
    expect(parseSaveBase({ content: '' })).toEqual({ content: '' });
    expect(parseSaveBase({ hash: 'a'.repeat(64) })).toEqual({ hash: 'a'.repeat(64) });
    for (const bad of [undefined, null, 'x', {}, { hash: 'A'.repeat(64) }, { content: 1 }, { content: 'a', hash: 'a'.repeat(64) }]) {
      expect(parseSaveBase(bad)).toBeNull();
    }
  });
});

describe('performSave conflict outcome (BUG-06)', () => {
  function loaded(content: string) {
    let state = createEditorState();
    const dispatch = vi.fn((a: Parameters<typeof editorReducer>[1]) => { state = editorReducer(state, a); });
    dispatch({ type: 'load', resourceKey: 'chapter:w:c1', content });
    dispatch({ type: 'edit', resourceKey: 'chapter:w:c1', content: `${content}+mine` });
    return { dispatch, get: () => state };
  }

  it('sends the loaded body as base; a conflict keeps the draft dirty and calls onConflict, not onSuccess', async () => {
    const s = loaded('원문');
    const save = vi.fn(async () => ({ ok: false, conflict: true, currentHash: 'f'.repeat(64), error: 'x' }));
    const onSuccess = vi.fn();
    const onFailure = vi.fn();
    const onConflict = vi.fn();
    const outcome = await performSave({ state: s.get(), readOnly: false, requestId: 'r1', dispatch: s.dispatch, save, onSuccess, onFailure, onConflict });
    expect(outcome).toBe('conflict');
    expect(save).toHaveBeenCalledWith('원문+mine', { content: '원문' });
    expect(onConflict).toHaveBeenCalledWith('f'.repeat(64));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    expect(s.get().currentContent).toBe('원문+mine');
    expect(s.get().savedContent).toBe('원문');
    expect(s.get().error).toBe(SAVE_CONFLICT_COPY);
    expect(selectSaveStatus(s.get())).toBe('failed');
  });

  it('an explicit base (overwrite) replaces the default', async () => {
    const s = loaded('원문');
    const save = vi.fn(async () => ({ ok: true }));
    const outcome = await performSave({ state: s.get(), readOnly: false, requestId: 'r2', dispatch: s.dispatch, save, base: { hash: 'e'.repeat(64) } });
    expect(outcome).toBe('saved');
    expect(save).toHaveBeenCalledWith('원문+mine', { hash: 'e'.repeat(64) });
    expect(selectSaveStatus(s.get())).toBe('saved');
  });
});

describe('editor pages wire the conflict dialog', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [page, action] of [
    ['app/studio/[workId]/chapters/[chapterId]/page.tsx', 'saveChapterContentAction'],
    ['app/studio/[workId]/kb/[nodeId]/page.tsx', 'saveNodeContentAction'],
  ] as const) {
    it(page, () => {
      const src = readFileSync(page, 'utf8');
      expect(src).toMatch(new RegExp(`${action}\\([^)]*saveBase\\)`));
      expect(src).toMatch(/onConflict: \(currentHash\) => saveConflict\.report\(currentHash\)/);
      expect(src).toMatch(/<SaveConflictDialog/);
      expect(src).toMatch(/copyDraftToClipboard\(editorRef\.current\.currentContent\)/);
    });
  }
});
