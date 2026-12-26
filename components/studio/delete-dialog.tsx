'use client';

import { Button } from '@/components/ui/button';
import { BUTTON_ROW } from '@/components/ui/button-row';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { josa } from '@/lib/text/josa';
import { cn } from '@/lib/utils';

/** 작품·회차 삭제 확인 창. `lines`가 null이면 개수를 아직 확인하는 중이다. */
export function DeleteDialog({
  open, onOpenChange, title, lines, confirmLabel, pending, blocked = false, onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  lines: string[] | null;
  confirmLabel: string;
  pending: boolean;
  /** 삭제할 수 없는 상태라 이유만 보여 준다. */
  blocked?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
      <DialogContent showCloseButton={false} className="p-6 sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="text-lg leading-[1.4] font-bold [overflow-wrap:anywhere]">‘{title}’{josa(title, 'eul')} 삭제할까요?</DialogTitle>
          <DialogDescription render={<div />} className="flex flex-col gap-1.5 text-[15px] leading-[1.6] text-foreground" aria-busy={lines === null}>
            {lines === null ? <p>확인하는 중이에요…</p> : lines.map((line) => <p key={line}>{line}</p>)}
          </DialogDescription>
        </DialogHeader>
        <div className={cn(BUTTON_ROW, 'ml-auto')}>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {blocked ? '닫기' : '취소'}
          </Button>
          {blocked ? null : (
            <Button type="button" disabled={pending || lines === null} onClick={onConfirm}
              className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:hover:bg-red-800">
              {confirmLabel}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
