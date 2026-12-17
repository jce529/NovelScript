'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DELETE_CONFIRM_PHRASE, isDeleteConfirmation } from '@/lib/settings/account-info';
import { deleteAccountAction } from './actions';

export interface DeleteAccountButtonProps {
  isWriter: boolean;
  /** Writer's non-deleted works. Ignored for readers. */
  worksCount?: number;
  balance?: number;
}

const formatCount = (n: number) => n.toLocaleString('ko-KR');

/** 32-03 (D-10): the summary sentence at the top of the dialog. */
export function deletionSummary({ isWriter, worksCount = 0, balance = 0 }: DeleteAccountButtonProps): string {
  const wallet = `잔액 ${formatCount(balance)}토큰이 삭제돼요.`;
  return isWriter ? `작품 ${formatCount(worksCount)}개, ${wallet}` : wallet;
}

export function DeleteAccountButton(props: DeleteAccountButtonProps) {
  const { isWriter } = props;
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const confirmed = isDeleteConfirmation(confirmText);

  const changeOpen = (next: boolean) => {
    if (pending) return;
    setOpen(next);
    if (!next) {
      setConfirmText('');
      setError(null);
    }
  };

  const confirm = () => {
    if (!confirmed || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteAccountAction(confirmText);
      if (result.ok) {
        router.replace('/login');
        router.refresh();
        return;
      }
      setError(result.message ?? '탈퇴를 끝내지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    });
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button ref={triggerRef} type="button" variant="link" className="h-11 px-0 text-destructive underline" onClick={() => setOpen(true)}>계정 탈퇴하기</Button>} />
      <DialogContent initialFocus={cancelRef} finalFocus={triggerRef}>
        <DialogHeader><DialogTitle>정말 탈퇴할까요?</DialogTitle></DialogHeader>
        <DialogDescription>
          <span className="block font-semibold text-foreground">{deletionSummary(props)}</span>
          <span className="block">탈퇴하면 되돌릴 수 없어요.</span>
          <span className="block">필명과 소개{isWriter ? ', 등록한 AI API 키' : ''}가 삭제되고, 같은 소셜 계정으로 다시 로그인하면 새 계정으로 시작해요.</span>
          <span className="block">결제·토큰 사용 기록은 법적·정산 목적으로 남아요.</span>
        </DialogDescription>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            confirm();
          }}
        >
          <Label htmlFor={inputId} className="text-sm font-semibold">확인을 위해 아래에 탈퇴를 입력해 주세요.</Label>
          <Input
            id={inputId}
            name="confirmation"
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder={DELETE_CONFIRM_PHRASE}
            autoComplete="off"
            disabled={pending}
            className="h-11 text-base"
          />
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <DialogClose render={<Button ref={cancelRef} type="button" variant="outline" className="h-11" disabled={pending}>취소</Button>} />
          <Button type="button" variant="destructive" className="h-11" onClick={confirm} disabled={!confirmed || pending}>
            {pending ? <span role="status">탈퇴 처리 중…</span> : '탈퇴하기'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
