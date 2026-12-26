'use client';

import { useId, useState, useTransition } from 'react';
import Link from 'next/link';
import { GripVertical } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import {
  DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove, sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { reorderChaptersAction } from '@/app/studio/[workId]/chapters/actions';
import { countChapterHoldersAction } from '@/app/studio/[workId]/chapters/[chapterId]/actions';
import { deleteChapterAction } from '@/app/studio/trash/actions';
import { Button } from '@/components/ui/button';
import { DeleteDialog } from '@/components/studio/delete-dialog';
import { chapterDeleteLines } from '@/lib/works/trash-view';
import { createOrderSaver } from '@/lib/studio/chapter-order';

export interface ChapterListItem {
  id: string;
  title: string;
  is_published: boolean;
  price_tier: number | null;
}

function ChapterRow({ workId, chapter, onDelete }: { workId: string; chapter: ChapterListItem; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: chapter.id });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 min-h-13 px-3 border-b last:border-b-0 bg-secondary"
    >
      <span {...attributes} {...listeners} className={`cursor-grab ${isDragging ? 'text-primary' : 'text-muted-foreground hover:text-primary'}`}>
        <GripVertical size={18} />
      </span>
      <Link href={`/studio/${workId}/chapters/${chapter.id}`} className="flex-1 truncate">{chapter.title}</Link>
      <Badge variant={chapter.is_published ? 'default' : 'outline'}>
        {chapter.is_published ? (chapter.price_tier ? `${chapter.price_tier} 토큰` : '무료') : '미발행'}
      </Badge>
      <Button type="button" variant="ghost" aria-label={`${chapter.title} 삭제`} onClick={onDelete}
        className="min-h-11 px-2 text-sm text-muted-foreground hover:text-destructive">
        삭제
      </Button>
    </li>
  );
}

export function ChapterList({ workId, chapters }: { workId: string; chapters: ChapterListItem[] }) {
  const [items, setItems] = useState(chapters);
  const [saveOrder] = useState(() => createOrderSaver(
    chapters,
    (order) => reorderChaptersAction(workId, order.map((c) => c.id)),
    (savedOrder, message) => {
      setItems(savedOrder);
      toast.error(message);
    },
  ));
  const [target, setTarget] = useState<ChapterListItem | null>(null);
  const [open, setOpen] = useState(false);
  /** null이면 확인하는 중이고, count가 null이면 확인하지 못한 것이다. */
  const [holders, setHolders] = useState<{ chapterId: string; count: number | null } | null>(null);
  const [deleting, startDelete] = useTransition();

  function askDelete(chapter: ChapterListItem) {
    setTarget(chapter);
    setHolders(null);
    setOpen(true);
    countChapterHoldersAction(chapter.id).then(
      (count) => setHolders({ chapterId: chapter.id, count }),
      () => setHolders({ chapterId: chapter.id, count: null }),
    );
  }

  function confirmDelete(chapter: ChapterListItem) {
    startDelete(async () => {
      try {
        const result = await deleteChapterAction(workId, chapter.id);
        if (result.ok) {
          setItems((current) => current.filter((item) => item.id !== chapter.id));
          toast.success('회차를 휴지통으로 옮겼어요.');
        } else toast.error(result.error);
      } catch {
        toast.error('삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      setOpen(false);
    });
  }

  // Stable SSR/hydration id for dnd-kit's aria-describedby (its own counter differs between server and client).
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  return (
    <>
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const oldIndex = items.findIndex((c) => c.id === active.id);
        const newIndex = items.findIndex((c) => c.id === over.id);
        const reordered = arrayMove(items, oldIndex, newIndex);
        setItems(reordered);
        void saveOrder(reordered);
      }}
    >
      <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ul className="rounded border overflow-hidden">
          {items.map((chapter) => (
            <ChapterRow key={chapter.id} workId={workId} chapter={chapter} onDelete={() => askDelete(chapter)} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
    {target ? (
      <DeleteDialog open={open} onOpenChange={setOpen} title={target.title} confirmLabel="회차 삭제" pending={deleting}
        lines={holders?.chapterId === target.id ? chapterDeleteLines(holders.count) : null}
        onConfirm={() => confirmDelete(target)} />
    ) : null}
    </>
  );
}
