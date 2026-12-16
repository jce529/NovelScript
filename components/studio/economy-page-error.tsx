'use client';

/**
 * 31-02/31-03 error.tsx body (UI-SPEC "읽기 실패 — 페이지 단위"): no error detail, stack or query on screen.
 */
import Link from 'next/link';
import { RefreshCw, TriangleAlert } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';

export function EconomyPageError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col px-4 py-6 md:px-6">
      <div role="alert" className="flex flex-col items-center rounded-xl border bg-card px-4 py-8 text-center">
        <span className="flex size-[52px] items-center justify-center rounded-full bg-destructive/10">
          <TriangleAlert aria-hidden="true" className="size-6 text-destructive" />
        </span>
        <h1 className="mt-3 text-base font-semibold">화면을 불러오지 못했어요</h1>
        <p className="mt-1 max-w-[320px] text-sm text-muted-foreground">잠시 후 다시 시도해 주세요. 지갑과 크레딧에는 영향이 없어요.</p>
        <button type="button" onClick={retry} className={buttonVariants({ className: 'mt-4 h-auto min-h-11 gap-2 px-4 font-semibold' })}>
          <RefreshCw aria-hidden="true" className="size-4" />
          다시 시도
        </button>
        <Link href="/studio" className="mt-3 inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:underline">
          스튜디오로 돌아가기
        </Link>
      </div>
    </main>
  );
}
