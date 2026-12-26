'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AgeRatingField } from '@/components/works/age-rating-field';
import { setWorkAgeRatingAction } from '@/app/studio/[workId]/settings/age-rating-actions';
import { isAgeRating, type AgeRating } from '@/lib/works/age-rating';

const SAVE_FAILED = '연령 등급을 저장하지 못했어요. 다시 시도해 주세요.';

/** 고르면 바로 저장하고, 실패하면 저장된 값으로 되돌린다. */
export function WorkAgeRatingSetting({ workId, initialRating }: { workId: string; initialRating: string | null }) {
  const [rating, setRating] = useState<AgeRating | null>(isAgeRating(initialRating) ? initialRating : null);
  const [pending, startTransition] = useTransition();

  function select(next: AgeRating) {
    const previous = rating;
    setRating(next);
    startTransition(async () => {
      try {
        const result = await setWorkAgeRatingAction(workId, next);
        if (result.ok) {
          toast.success('연령 등급을 저장했어요.');
          return;
        }
        toast.error(result.error);
      } catch {
        toast.error(SAVE_FAILED);
      }
      setRating(previous);
    });
  }

  return (
    <section aria-labelledby="work-age-rating-heading" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 id="work-age-rating-heading" className="text-sm font-semibold leading-[1.2]">연령 등급</h2>
      {rating === null ? (
        <p className="text-sm leading-[1.6] text-muted-foreground">아직 고르지 않았어요. 다음에 회차를 발행하려면 골라 주세요.</p>
      ) : null}
      <AgeRatingField value={rating} onChange={select} disabled={pending} hideLegend />
    </section>
  );
}
