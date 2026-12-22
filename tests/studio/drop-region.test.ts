import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { innermostRegion } from '@/components/studio/drop-region';

type Node = { name: string; parentElement: Node | null };
const node = (name: string, parentElement: Node | null = null): Node => ({ name, parentElement });
const container = (id: string, current: Node | null) => ({ id, node: { current } });

function run(stack: Node[], containers: ReturnType<typeof container>[], pointer: { x: number; y: number } | null = { x: 5, y: 5 }) {
  const elementsFromPoint = vi.fn(() => stack);
  vi.stubGlobal('document', { elementsFromPoint });
  const hits = innermostRegion({
    pointerCoordinates: pointer,
    collisionRect: { left: 100, top: 40, width: 60, height: 20, right: 160, bottom: 60 },
    droppableContainers: containers,
  } as unknown as Parameters<typeof innermostRegion>[0]);
  return { ids: hits.map((hit) => hit.id), elementsFromPoint };
}

afterEach(() => vi.unstubAllGlobals());

describe('innermostRegion', () => {
  const list = node('ul');
  const people = node('li 인물', list);
  const docRow = node('li 유서연', people);
  const sub = node('li 하위', people);
  const subDoc = node('li 하위 문서', sub);
  const containers = [container('people', people), container('sub', sub)];

  it('a document row inside a folder drops into that folder', () => {
    expect(run([docRow, people, list], containers).ids).toEqual(['people']);
  });
  it('nested folders: the innermost one wins', () => {
    expect(run([subDoc, sub, people, list], containers).ids).toEqual(['sub']);
  });
  it('ignores the dragged chip on top and returns nothing outside every folder', () => {
    const chip = node('chip', node('body'));
    expect(run([chip, docRow], containers).ids).toEqual(['people']);
    expect(run([chip, list], containers).ids).toEqual([]);
  });
  it('uses the centre of the dragged item when there is no pointer (keyboard)', () => {
    expect(run([docRow], containers, null).elementsFromPoint).toHaveBeenCalledWith(130, 50);
  });
});

describe('wiring', () => {
  const placement = readFileSync('app/studio/[workId]/chapters/[chapterId]/ai-panel/PlacementTree.tsx', 'utf8');
  it('both trees share the region rule, and the placement chip is drawn on body (dialog is transformed)', () => {
    expect(placement).toContain('collisionDetection={innermostRegion}');
    expect(placement).toMatch(/createPortal\(\s*<DragOverlay/);
    expect(readFileSync('components/studio/tree-dnd.tsx', 'utf8')).toContain('collisionDetection={innermostRegion}');
  });
});
