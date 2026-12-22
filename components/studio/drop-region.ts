import type { CollisionDetection } from '@dnd-kit/core';

/** Drop target = the innermost droppable element actually under the pointer. A folder registers its whole
 * area (its row plus everything listed inside it), so areas nest and the deepest one wins. Hit-testing the
 * DOM instead of comparing rectangles means rows scrolled out of a list never catch a drop. The keyboard
 * sensor has no pointer, so the centre of the dragged item stands in for it. */
export const innermostRegion: CollisionDetection = ({ pointerCoordinates, collisionRect, droppableContainers }) => {
  const x = pointerCoordinates?.x ?? collisionRect.left + collisionRect.width / 2;
  const y = pointerCoordinates?.y ?? collisionRect.top + collisionRect.height / 2;
  const regions = new Map<Element, (typeof droppableContainers)[number]>();
  for (const container of droppableContainers) {
    if (container.node.current) regions.set(container.node.current, container);
  }
  // The dragged chip is on top of the stack but outside every region, so it is skipped.
  for (const hit of document.elementsFromPoint(x, y)) {
    for (let el: Element | null = hit; el; el = el.parentElement) {
      const droppableContainer = regions.get(el);
      if (droppableContainer) return [{ id: droppableContainer.id, data: { droppableContainer, value: 1 } }];
    }
  }
  return [];
};
