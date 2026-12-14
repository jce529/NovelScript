'use client';

import { TriangleAlert } from 'lucide-react';

export default function RankingError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-6 pb-12">
      <div
        role="alert"
        data-slot="ranking-error-boundary"
        className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-center"
      >
        <TriangleAlert aria-hidden="true" className="size-6 text-muted-foreground" />
        <p className="text-lg leading-[1.2] font-semibold text-foreground">순위를 불러오지 못했어요</p>
        <p className="text-sm leading-[1.5] font-normal text-muted-foreground">
          잠시 후 다시 시도해 주세요.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-background px-4 py-2 text-sm leading-[1.5] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        >
          다시 불러오기
        </button>
      </div>
    </main>
  );
}
