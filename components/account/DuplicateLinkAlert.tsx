'use client';

import { useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { VerificationProvider } from '@/lib/auth/verification';

const PROVIDER_NAME: Record<VerificationProvider, string> = { kakao: '카카오', google: '구글' };

export function duplicateLinkCopy(provider: VerificationProvider) {
  const name = PROVIDER_NAME[provider];
  return {
    title: `이 ${name} 계정은 다른 NovelScript 계정에 연결돼 있어요`,
    steps: [
      '다른 계정(구글 또는 카카오)으로 연결해 보세요.',
      `${name} 계정이 연결된 NovelScript 계정으로 로그인해 보세요.`,
      // D-11 (RESEARCH Q1, HIGH): deletion purges auth.identities, so the social can be linked again.
      '그 계정이 필요 없다면 탈퇴하면 연결이 풀려요. 탈퇴한 계정은 되돌릴 수 없어요.',
    ],
  };
}

/**
 * Phase 25 (D-10·D-11, UI-SPEC 3): inline guidance for a social already linked to another account.
 * The provider is captured once in client state: the page re-renders without the query after
 * LinkResultToast cleans the URL (provider becomes null), but this stays mounted and keeps showing
 * the guidance until closed or reloaded. Render it unconditionally for unverified accounts.
 * No unlink, merge or "log in as the other account" action (D-08·D-10).
 */
export function DuplicateLinkAlert({ provider: initialProvider }: { provider: VerificationProvider | null }) {
  const [provider, setProvider] = useState(initialProvider);
  if (!provider) return null;
  const copy = duplicateLinkCopy(provider);

  return (
    <div role="alert" className="relative flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-4">
      <div className="flex items-start gap-2 pr-10">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <p className="text-sm font-semibold text-destructive">{copy.title}</p>
      </div>
      <ol className="list-decimal pl-10 text-xs leading-normal text-muted-foreground">
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="안내 닫기"
        className="absolute right-0.5 top-0.5 size-11"
        onClick={() => setProvider(null)}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
