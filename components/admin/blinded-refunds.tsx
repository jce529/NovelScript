'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { refundBlindedChapterAction } from '@/app/admin/refunds/actions';
import type { BlindedRefundGroup } from '@/lib/admin/blinded-refunds';
import { chapterLabel } from '@/lib/payments/format';

const num = (n: number) => n.toLocaleString('ko-KR');

function GroupRow({ group: g }: { group: BlindedRefundGroup }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const name = `${g.workTitle} · ${chapterLabel(g.chapterNumber, g.chapterTitle)}`;

  function refund() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await refundBlindedChapterAction({ chapterId: g.chapterId });
        if (!result.ok) {
          setError(
            result.error === 'stale_target'
              ? '블라인드가 풀린 회차예요. 새로고침해 주세요.'
              : '환불을 끝내지 못했어요. 새로고침해 남은 구매자를 확인해 주세요.',
          );
          return;
        }
        setOpen(false);
        toast(
          result.data.remaining > 0
            ? `${num(result.data.refunded)}명에게 환불했어요. ${num(result.data.remaining)}명이 남았어요`
            : `${num(result.data.refunded)}명에게 ${num(result.data.tokens)}토큰을 돌려줬어요`,
        );
      } catch {
        setError('환불을 끝내지 못했어요. 새로고침해 남은 구매자를 확인해 주세요.');
      }
    });
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="font-medium [overflow-wrap:anywhere]">{name}</p>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {g.blindScope === 'work' ? '작품' : '회차'} 블라인드{g.blindReason ? ` · 사유: ${g.blindReason}` : ''}
        </p>
        <p className="text-sm text-muted-foreground">
          구매자 {num(g.buyers)}명 · 돌려줄 토큰 {num(g.tokens)} · 회수할 작가 크레딧 {num(g.authorCredit)}
        </p>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button className="h-11 px-4" />}>{num(g.buyers)}명에게 환불</DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>구매자 {num(g.buyers)}명에게 환불할까요?</DialogTitle>
          <p className="text-sm [overflow-wrap:anywhere]">{name}</p>
          <DialogDescription className="rounded-lg bg-muted p-3">
            독자에게 모두 {num(g.tokens)}토큰을 돌려주고 소장 권한을 끝냅니다. 작가 크레딧 {num(g.authorCredit)}토큰을 회수하며,
            작가의 잔액이 모자라면 부족분은 플랫폼이 부담합니다. 되돌릴 수 없습니다.
          </DialogDescription>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11 px-4" onClick={() => setOpen(false)}>닫기</Button>
            <Button className="h-11 px-4" disabled={pending} onClick={refund}>환불하기</Button>
          </div>
        </DialogContent>
      </Dialog>
    </li>
  );
}

export function BlindedRefunds({ groups }: { groups: BlindedRefundGroup[] }) {
  return (
    <section aria-labelledby="blinded-heading" className="rounded-xl border bg-card p-4 md:p-6">
      <h2 id="blinded-heading" className="font-semibold">블라인드된 소장 회차</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        블라인드로 읽지 못하게 된 회차를 산 독자에게 낸 토큰을 모두 돌려줍니다. 블라인드를 풀 예정이면 환불하지 마세요.
      </p>
      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">환불할 회차가 없어요.</p>
      ) : (
        <ul className="mt-2 divide-y">{groups.map((g) => <GroupRow key={g.chapterId} group={g} />)}</ul>
      )}
    </section>
  );
}
