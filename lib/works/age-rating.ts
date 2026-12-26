/** A-17: 작품 연령 등급. 성인 등급은 없다(성인 작품은 받지 않는다). DB 확인은 0080의 works_age_rating_check. */
export const AGE_RATINGS = ['all', '12', '15'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];

export const AGE_RATING_OPTIONS: ReadonlyArray<{ value: AgeRating; label: string; description: string }> = [
  { value: 'all', label: '전체', description: '누구나 볼 수 있어요' },
  { value: '12', label: '12세 이상', description: '가벼운 폭력, 갈등' },
  { value: '15', label: '15세 이상', description: '전투, 복수, 연애 묘사' },
];

export const ADULT_NOT_ALLOWED_NOTICE =
  '성인 작품은 올릴 수 없어요. 노골적인 성적 묘사나 지나치게 잔인한 묘사가 있으면 비공개될 수 있어요.';
export const AGE_RATING_REQUIRED_MESSAGE = '연령 등급을 골라 주세요.';

export function isAgeRating(value: unknown): value is AgeRating {
  return typeof value === 'string' && (AGE_RATINGS as readonly string[]).includes(value);
}

/** 작품 화면용: "15세 이상". 등급을 아직 고르지 않은 작품은 null이라 아무것도 보여 주지 않는다. */
export function ageRatingLabel(value: string | null | undefined): string | null {
  return AGE_RATING_OPTIONS.find((option) => option.value === value)?.label ?? null;
}

/** 목록 카드용: "15세", "전체". */
export function ageRatingShortLabel(value: string | null | undefined): string | null {
  return ageRatingLabel(value)?.replace(' 이상', '') ?? null;
}
