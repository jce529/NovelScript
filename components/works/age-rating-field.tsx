'use client';

import { useId } from 'react';
import { ADULT_NOT_ALLOWED_NOTICE, AGE_RATING_OPTIONS, type AgeRating } from '@/lib/works/age-rating';

/** 연령 등급 라디오 카드. 새 작품 만들기, 작품 설정, 발행 전 확인 창에서 같이 쓴다. */
export function AgeRatingField({
  value, onChange, disabled = false, legend = '연령 등급 (필수)', hideLegend = false,
}: {
  value: AgeRating | null;
  onChange: (value: AgeRating) => void;
  disabled?: boolean;
  legend?: string;
  hideLegend?: boolean;
}) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled} aria-describedby={`${id}-notice`}>
      <legend className={hideLegend ? 'sr-only' : 'mb-2 text-sm font-semibold'}>{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
        {AGE_RATING_OPTIONS.map((option) => (
          <label key={option.value}
            className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-input px-3.5 py-3 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60">
            <input type="radio" name={id} value={option.value} checked={value === option.value}
              onChange={() => onChange(option.value)} className="mt-1 size-4 shrink-0 accent-primary outline-none" />
            <span className="min-w-0">
              <span className="block text-[15px] font-bold">{option.label}</span>
              <span className="mt-0.5 block text-[13px] leading-normal text-muted-foreground">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
      <p id={`${id}-notice`} className="text-[13px] leading-[1.6] text-muted-foreground">{ADULT_NOT_ALLOWED_NOTICE}</p>
    </fieldset>
  );
}
