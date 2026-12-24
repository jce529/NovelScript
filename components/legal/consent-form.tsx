'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { acceptConsentAction, declineConsentAction, type ConsentFormState } from '@/lib/legal/consent-actions';

const ITEMS = [
  { name: 'age', label: '(필수) 만 14세 이상이에요', href: null },
  { name: 'terms', label: '(필수) 이용약관 동의', href: '/terms' },
  { name: 'privacy', label: '(필수) 개인정보 수집·이용 동의', href: '/privacy' },
] as const;

const initial: ConsentFormState = {};

export function ConsentForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(acceptConsentAction, initial);
  return (
    <div className="flex flex-col gap-2">
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <fieldset className="rounded-lg border border-border px-3 py-1">
          <legend className="px-1 text-xs">가입 동의</legend>
          {ITEMS.map((item) => (
            <div key={item.name} className="flex items-center gap-2">
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm">
                <input type="checkbox" name={item.name} required className="size-5 shrink-0 accent-primary" />
                {item.label}
              </label>
              {item.href && (
                <a href={item.href} target="_blank" rel="noopener" aria-label={`${item.label} 내용 보기 (새 탭)`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs text-muted-foreground underline focus-visible:outline-2 focus-visible:outline-ring">
                  보기
                </a>
              )}
            </div>
          ))}
        </fieldset>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" disabled={pending} className="min-h-11">
          {pending ? '저장 중…' : '동의하고 시작하기'}
        </Button>
      </form>
      <form action={declineConsentAction} className="flex justify-center">
        <Button type="submit" variant="link" className="min-h-11 text-muted-foreground">동의하지 않고 로그아웃</Button>
      </form>
    </div>
  );
}
