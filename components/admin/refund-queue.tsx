'use client';

import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { checkTossCancelAction, rejectRefundRequestAction } from '@/app/admin/refunds/actions';
import { formatWalletDate } from '@/lib/payments/format';
import type { RefundQueueItem, ShortfallOrder } from '@/lib/admin/refunds';

const num = (n: number) => n.toLocaleString('ko-KR');
const FAILED = '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function suggestion(item: RefundQueueItem): string {
  if (!item.quote || item.quote.suggestedKrw <= 0) return '없음 (이 결제의 토큰을 모두 사용)';
  const left = item.amountKrw - item.canceledAmountKrw;
  if (item.quote.suggestedKrw < left) return `최대 ${num(item.quote.suggestedKrw)}원`;
  return `${num(left)}원 (${item.canceledAmountKrw > 0 ? '남은 금액' : '전액'})`;
}

function RequestCard({ item }: { item: RefundQueueItem }) {
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function check() {
    startTransition(async () => {
      try {
        const result = await checkTossCancelAction({ orderId: item.orderId });
        if (!result.ok) toast.error('토스에서 결제를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
        else if (result.data.canceledAmountKrw > item.canceledAmountKrw) toast('취소를 확인하고 토큰을 회수했어요');
        else toast('토스에 새로 취소된 금액이 없어요');
      } catch {
        toast.error(FAILED);
      }
    });
  }

  function reject() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await rejectRefundRequestAction({ requestId: item.id, note });
        if (result.ok) {
          setOpen(false);
          toast('요청을 거절했어요');
        } else {
          setError(result.error === 'conflict' ? '이미 처리된 요청이에요. 새로고침해 주세요.' : FAILED);
        }
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <li className="rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {num(item.tokenAmount)}토큰 · {num(item.amountKrw)}원
        </h2>
        <Badge variant={item.quote?.kind === 'full' ? 'secondary' : 'outline'}>
          {item.quote?.kind === 'full' ? '7일 이내 · 미사용' : '개별 검토'}
        </Badge>
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="주문번호">{item.orderId}</Field>
        <Field label="결제 시각">{item.paidAt ? formatWalletDate(item.paidAt) : '-'}</Field>
        <Field label="현재 잔액">{num(item.balance)}토큰</Field>
        <Field label="권장 취소 금액">
          <span className="font-medium">{suggestion(item)}</span>
        </Field>
      </dl>
      <p className="mt-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">사유: {item.reason ?? '적지 않음'}</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button variant="outline" className="h-11 px-4" disabled={pending} />}>거절</DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogTitle>환불 요청 거절</DialogTitle>
            <DialogDescription>적은 사유는 사용자의 지갑에 그대로 보입니다.</DialogDescription>
            <div className="flex flex-col gap-2">
              <Label htmlFor={noteId}>거절 사유 (필수)</Label>
              <Textarea id={noteId} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="h-11 px-4" onClick={() => setOpen(false)}>닫기</Button>
              <Button className="h-11 px-4" disabled={pending || !note.trim()} onClick={reject}>거절하기</Button>
            </div>
          </DialogContent>
        </Dialog>
        <Button className="h-11 px-4" disabled={pending} onClick={check}>토스 취소 확인</Button>
      </div>
    </li>
  );
}

export function RefundQueue({ requests, shortfalls }: { requests: RefundQueueItem[]; shortfalls: ShortfallOrder[] }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        실제 취소는 토스 상점관리자에서 주문번호를 찾아 진행해 주세요. 취소가 확인되면 토큰이 회수되고 요청이 완료돼요.
        알림이 오지 않으면 ‘토스 취소 확인’을 눌러 주세요. 이 버튼은 결제를 취소하지 않아요.
      </p>
      {requests.length === 0 ? (
        <p className="text-muted-foreground">처리할 환불 요청이 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {requests.map((item) => <RequestCard key={item.id} item={item} />)}
        </ul>
      )}
      {shortfalls.length > 0 ? (
        <section aria-labelledby="shortfall-heading" className="flex flex-col gap-2">
          <h2 id="shortfall-heading" className="font-semibold">회수하지 못한 토큰</h2>
          <ul className="divide-y">
            {shortfalls.map((o) => (
              <li key={o.orderId} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span className="[overflow-wrap:anywhere]">{o.orderId}</span>
                <span>{num(o.canceledAmountKrw)}원 취소 · 미회수 {num(o.shortfallTokens)}토큰</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
