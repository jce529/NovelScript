'use client';

import { useActionState } from 'react';
import { confirmMailLinkAction } from '@/lib/auth/mail-link-actions';
import type { AuthFormState } from '@/lib/auth/email-password';
import type { MailLink } from '@/lib/auth/mail-link';

const initial: AuthFormState = {};

export function ConfirmMailLinkForm({ link, next }: { link: MailLink; next: string }) {
  const [state, action, pending] = useActionState(confirmMailLinkAction, initial);
  return (
    <form action={action} className="flex w-72 flex-col gap-2">
      <input type="hidden" name="token_hash" value={link.tokenHash} />
      <input type="hidden" name="type" value={link.type} />
      <input type="hidden" name="next" value={next} />
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <button type="submit" disabled={pending} className="rounded bg-black px-4 py-2 text-white disabled:opacity-60">
        {link.type === 'recovery' ? '비밀번호 재설정 계속하기' : '이메일 인증하기'}
      </button>
    </form>
  );
}
