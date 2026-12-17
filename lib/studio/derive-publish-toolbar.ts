/**
 * Phase 25 (D-13, AUTH-11): publish toolbar state for the chapter screen.
 *
 * - Verified (or not loaded yet): unchanged — 무료/유료 toggle, price select when paid.
 * - Unverified: 유료 is disabled with the lock notice; a new or free chapter publishes for free.
 *   A chapter that already has a saved price keeps it (never silently set to null, T-25-08): the
 *   saved price stays visible but locked and publishing is blocked until the writer explicitly
 *   picks 무료 (or verifies).
 */
export interface PublishToolbarInput {
  /** null while the chapter is loading. */
  isVerified: boolean | null;
  savedPriceTier: number | null;
  isPaid: boolean;
}

export interface PublishToolbarState {
  paidDisabled: boolean;
  showPriceSelect: boolean;
  priceSelectDisabled: boolean;
  publishDisabled: boolean;
  notice: boolean;
}

export function derivePublishToolbar({ isVerified, savedPriceTier, isPaid }: PublishToolbarInput): PublishToolbarState {
  if (isVerified !== false) {
    return { paidDisabled: false, showPriceSelect: isPaid, priceSelectDisabled: false, publishDisabled: false, notice: false };
  }
  const keepsSavedPrice = isPaid && savedPriceTier !== null;
  return {
    paidDisabled: true,
    showPriceSelect: keepsSavedPrice,
    priceSelectDisabled: true,
    publishDisabled: isPaid,
    notice: true,
  };
}

export const PAID_LOCK_COPY = {
  notice: '본인 확인 후 유료 발행할 수 있어요',
  link: '확인하러 가기',
  unsaved: '저장하지 않은 변경이 있어요. 저장한 뒤 이동해 주세요.',
} as const;
