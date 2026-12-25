'use client';

import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { requestTopupRefundAction } from '@/lib/payments/refund-actions';
import { REFUND_REASON_MAX } from '@/lib/payments/refund-policy';

export function RefundRequestButton({
  orderId,
  tokenAmount,
  amountKrw,
  kind,
}: {
  orderId: string;
  tokenAmount: number;
  amountKrw: number;
  kind: 'full' | 'review';
}) {
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const tokens = tokenAmount.toLocaleString('ko-KR');

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await requestTopupRefundAction({ orderId, reason });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setOpen(false);
        toast('환불을 요청했어요');
      } catch {
        setError('요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="h-11 w-full px-2" />}>환불 요청</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>환불 요청</DialogTitle>
        <p className="text-sm">
          {tokens}토큰 · {amountKrw.toLocaleString('ko-KR')}원
        </p>
        <DialogDescription className="rounded-lg bg-muted p-3">
          {kind === 'full'
            ? `전액 환불 대상이에요. 환불되면 ${tokens}토큰이 회수돼요.`
            : '결제 후 7일이 지났거나 토큰을 일부 사용해서 확인이 필요해요. 전액 환불되지 않을 수 있어요.'}
        </DialogDescription>
        <div className="flex flex-col gap-2">
          <Label htmlFor={reasonId}>사유 (선택)</Label>
          <Textarea
            id={reasonId}
            rows={3}
            maxLength={REFUND_REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" className="h-11 px-4" onClick={() => setOpen(false)}>
            닫기
          </Button>
          <Button className="h-11 px-4" disabled={pending} onClick={submit}>
            요청하기
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
