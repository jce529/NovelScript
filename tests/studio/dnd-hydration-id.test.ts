import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/studio/[workId]/chapters/actions', () => ({ reorderChaptersAction: vi.fn(), moveChapterAction: vi.fn() }));
vi.mock('@/app/studio/[workId]/kb/[nodeId]/actions', () => ({ moveKbNodeAction: vi.fn() }));

const { ChapterList } = await import('@/components/studio/chapter-list');
const { TreeDndProvider, useTreeDrag } = await import('@/components/studio/tree-dnd');
const { EraBoard } = await import('@/components/world-tree/era-board');

const describedBy = (html: string) => [...html.matchAll(/aria-describedby="([^"]*)"/g)].map((match) => match[1]);

const chapterList = createElement(ChapterList, {
  workId: 'w',
  chapters: ['c1', 'c2'].map((id) => ({ id, title: id, is_published: false, price_tier: null })),
});

const eraBoard = createElement(EraBoard, {
  initialState: {
    draft: {
      branchId: 'b', branchKind: 'trunk', branchWorkId: 'w1',
      eras: [{ id: 'e1', position: 0, name: '1시대', yearLabel: null, memo: null, inherited: false }],
      placements: ['w1', 'w2'].map((workId, position) => ({ workId, eraId: 'e1', orderIndex: position, concurrentWithPrev: false, relationLabel: null })),
    },
    baseline: { eras: [], placements: [] },
    works: {},
    tabs: [],
  },
  onSave: vi.fn(),
});

function TreeRow() {
  const { attributes } = useTreeDrag({ kind: 'chapter', chapterId: 'c1', name: '1화', folderId: null });
  return createElement('span', attributes);
}
const tree = createElement(
  TreeDndProvider, { workId: 'w', workTree: [], accountTree: [], chaptersByFolderId: {} }, createElement(TreeRow),
);

/**
 * Without an `id`, DndContext numbers `DndDescribedBy-N` from a module-level counter. The server process keeps
 * counting across requests while every browser starts at 0, so the first client render differs from the server
 * HTML (Phase 02 BUG-06). Here the counter also moves on between two renders, so the output must not depend on it.
 */
describe('drag handles keep the same aria-describedby however often the runtime has rendered', () => {
  it.each([
    ['ChapterList', chapterList, 2],
    ['EraBoard', eraBoard, 2],
    ['TreeDndProvider', tree, 1],
  ])('%s', (_name, element, handles) => {
    const first = describedBy(renderToString(element));
    const later = describedBy(renderToString(element));
    expect(first).toHaveLength(handles);
    expect(later).toEqual(first);
  });
});
