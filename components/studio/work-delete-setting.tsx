'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DeleteDialog } from '@/components/studio/delete-dialog';
import { deleteWorkAction, getWorkDeleteSummaryAction } from '@/app/studio/trash/actions';
import { workDeleteLines, type WorkDeleteSummary } from '@/lib/works/trash-view';

export function WorkDeleteSetting({ workId, title }: { workId: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** undefined = 확인하는 중, null = 확인하지 못함 */
  const [summary, setSummary] = useState<WorkDeleteSummary | null | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  function openDialog() {
    setSummary(undefined);
    setOpen(true);
    getWorkDeleteSummaryAction(workId).then(setSummary, () => setSummary(null));
  }

  function confirm() {
    startTransition(async () => {
      try {
        const result = await deleteWorkAction(workId);
        if (result.ok) {
          toast.success('작품을 휴지통으로 옮겼어요.');
          router.replace('/studio');
          return;
        }
        toast.error(result.error);
      } catch {
        toast.error('삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      setOpen(false);
    });
  }

  return (
    <section aria-labelledby="work-delete-heading" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 id="work-delete-heading" className="text-sm font-semibold leading-[1.2]">작품 삭제</h2>
      <p className="text-sm leading-[1.6] text-muted-foreground">
        삭제하면 독자 화면에서 바로 사라져요. 30일 안에는 되살릴 수 있어요. 토큰을 내고 소장한 독자는 삭제한 뒤에도 소장한 회차를 계속 읽을 수 있어요.
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" variant="outline" onClick={openDialog}
          className="min-h-11 border-red-300 px-4 font-semibold text-red-700 hover:text-red-800 dark:border-red-800 dark:text-red-400">
          작품 삭제
        </Button>
        <Link href="/studio/trash"
          className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          휴지통 보기
        </Link>
      </div>
      <DeleteDialog open={open} onOpenChange={setOpen} title={title} confirmLabel="작품 삭제" pending={pending}
        blocked={summary?.hasChildBranches === true}
        lines={summary === undefined ? null : workDeleteLines(summary)} onConfirm={confirm} />
    </section>
  );
}
