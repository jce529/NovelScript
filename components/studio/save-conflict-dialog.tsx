'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

/**
 * BUG-06 (Phase 14 5.14): shown when a save was refused because the stored body changed after this
 * editor loaded it (a proposal accepted or reverted, another tab saved). Nothing was saved; the
 * writer's text stays in the editor until they pick an action.
 */
export function SaveConflictDialog({
  open, subject, onOpenChange, onReload, onOverwrite,
}: {
  open: boolean;
  /** '회차' | '문서' */
  subject: string;
  onOpenChange: (open: boolean) => void;
  onReload: () => void;
  onOverwrite: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>다른 곳에서 {subject} 본문이 바뀌었어요</DialogTitle>
          <DialogDescription>
            이 화면을 연 뒤 제안 수락·되돌리기나 다른 탭의 저장으로 본문이 바뀌어서, 지금 내용은 저장하지 않았어요.
            최신 본문을 불러오면 지금 고친 내용은 클립보드에 복사해 둬요. 덮어쓰면 그 사이 바뀐 내용이 사라져요.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onOverwrite}>내 내용으로 덮어쓰기</Button>
          <Button onClick={onReload}>최신 본문 불러오기</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Conflict answer, keyed so a dialog for one resource never shows on another. */
export function useSaveConflict(resourceKey: string) {
  const [conflict, setConflict] = useState<{ key: string; currentHash: string | null } | null>(null);
  const open = conflict !== null && conflict.key === resourceKey;
  return {
    open,
    currentHash: open ? conflict.currentHash : null,
    report: (currentHash: string | null) => setConflict({ key: resourceKey, currentHash }),
    clear: () => setConflict(null),
  };
}

/** The writer's draft goes to the clipboard before a reload replaces it; false = do not reload. */
export async function copyDraftToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const CONFLICT_COPY = {
  copyFailed: '지금 고친 내용을 클립보드에 복사하지 못해 불러오지 않았어요. 본문을 직접 복사해 둔 뒤 페이지를 새로고침하면 최신 본문이 열려요.',
  reloadFailed: '최신 본문을 불러오지 못했어요. 잠시 후 다시 시도해주세요.',
  reloaded: '최신 본문을 불러왔어요. 고친 내용은 클립보드에 있어요.',
} as const;
