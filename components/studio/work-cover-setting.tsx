'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { CoverPicker } from '@/components/works/cover-picker';
import { resetWorkCoverAction, uploadWorkCoverAction } from '@/app/studio/[workId]/settings/cover-actions';
import type { CoverResult } from '@/lib/works/cover';
import { COVER_ERRORS } from '@/lib/works/cover-rules';

export function WorkCoverSetting({ workId, title, genre, authorName, coverImageUrl, removedReason }: {
  workId: string;
  title: string;
  genre: string | null;
  authorName: string | null;
  coverImageUrl: string | null;
  /** 관리자가 표지를 내린 이유. 새 표지를 올리면 사라진다. */
  removedReason: string | null;
}) {
  const [url, setUrl] = useState(coverImageUrl);
  const [reason, setReason] = useState(removedReason);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(call: () => Promise<CoverResult>, message: string) {
    setError(null);
    startTransition(async () => {
      let result: CoverResult;
      try {
        result = await call();
      } catch {
        result = { ok: false, error: COVER_ERRORS.failed };
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setUrl(result.coverImageUrl);
      if (result.coverImageUrl) setReason(null);
      toast.success(message);
    });
  }

  return (
    <section aria-labelledby="work-cover-heading" className="flex min-w-0 flex-col gap-3.5 rounded-xl border bg-card p-4">
      <h2 id="work-cover-heading" className="text-sm font-semibold leading-[1.2]">표지</h2>
      {reason && !url ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-[13px] leading-[1.6] [overflow-wrap:anywhere]">
          올린 표지를 운영자가 내렸어요. 이유: {reason}
        </p>
      ) : null}
      <div className="flex flex-wrap items-start gap-5">
        <div className="w-[168px] shrink-0">
          <CoverPicker title={title} genre={genre} authorName={authorName} coverUrl={url} pending={pending} error={error}
            onPick={(cover) => {
              const form = new FormData();
              form.set('workId', workId);
              form.set('cover', cover, 'cover.jpg');
              save(() => uploadWorkCoverAction(form), '표지를 저장했어요.');
            }}
            onReset={() => save(() => resetWorkCoverAction(workId), '기본 표지로 되돌렸어요.')} />
        </div>
        <p className="min-w-0 flex-[1_1_15rem] text-sm leading-[1.6] text-muted-foreground">
          목록과 작품 화면에 보여요. 다른 사람의 그림을 허락 없이 쓰면 신고로 내려갈 수 있어요.
        </p>
      </div>
    </section>
  );
}
