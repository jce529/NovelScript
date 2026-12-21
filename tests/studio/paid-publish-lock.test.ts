import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { derivePublishToolbar, PAID_LOCK_COPY } from '../../lib/studio/derive-publish-toolbar';

vi.mock('sonner', () => ({ toast: vi.fn() }));
import { PaidLockNotice, PAID_LOCK_NOTICE_ID } from '../../components/account/PaidLockNotice';

describe('derivePublishToolbar (AUTH-11, D-13)', () => {
  it('unverified new/free chapter: free publish allowed, paid locked, no price select', () => {
    expect(derivePublishToolbar({ isVerified: false, savedPriceTier: null, isPaid: false })).toEqual({
      paidDisabled: true,
      showPriceSelect: false,
      priceSelectDisabled: true,
      publishDisabled: false,
      notice: true,
    });
  });

  it('unverified saved paid chapter: saved price shown but locked, republish blocked', () => {
    expect(derivePublishToolbar({ isVerified: false, savedPriceTier: 30, isPaid: true })).toEqual({
      paidDisabled: true,
      showPriceSelect: true,
      priceSelectDisabled: true,
      publishDisabled: true,
      notice: true,
    });
  });

  it('explicitly choosing 무료 lets the unverified writer publish with no price', () => {
    const state = derivePublishToolbar({ isVerified: false, savedPriceTier: 30, isPaid: false });
    expect(state.publishDisabled).toBe(false);
    expect(state.showPriceSelect).toBe(false);
    expect(state.paidDisabled).toBe(true);
  });

  it('after verification (or while loading) nothing is locked', () => {
    for (const isVerified of [true, null]) {
      expect(derivePublishToolbar({ isVerified, savedPriceTier: 30, isPaid: true })).toEqual({
        paidDisabled: false,
        showPriceSelect: true,
        priceSelectDisabled: false,
        publishDisabled: false,
        notice: false,
      });
      expect(derivePublishToolbar({ isVerified, savedPriceTier: null, isPaid: false }).showPriceSelect).toBe(false);
    }
  });
});

describe('PaidLockNotice', () => {
  it('renders the notice with a 44px link back to the account section', () => {
    const href = '/settings/account?next=%2Fstudio%2Fw1%2Fchapters%2Fc1#identity-verification';
    const html = renderToStaticMarkup(React.createElement(PaidLockNotice, { href, hasUnsavedChanges: false }));
    expect(html).toContain(`id="${PAID_LOCK_NOTICE_ID}"`);
    expect(html).toContain(PAID_LOCK_COPY.notice);
    expect(html).toContain(`href="${href.replace(/&/g, '&amp;')}"`);
    expect(html).toContain('min-h-11');
    expect(html).toContain(`>${PAID_LOCK_COPY.link}<`);
  });
});

describe('chapter page wiring', () => {
  const src = readFileSync('app/studio/[workId]/chapters/[chapterId]/page.tsx', 'utf8');

  it('uses the derived toolbar state and links the disabled paid button to the notice', () => {
    expect(src).toContain('derivePublishToolbar({ isVerified, savedPriceTier, isPaid })');
    expect(src).toContain('aria-describedby={publishToolbar.notice ? PAID_LOCK_NOTICE_ID : undefined}');
    expect(src).toContain('disabled={publishToolbar.paidDisabled}');
    expect(src).toContain('publishToolbar.publishDisabled');
  });

  it('never clears a saved price on load', () => {
    expect(src).toContain('setIsPaid(chapter.price_tier !== null);');
    expect(src).not.toMatch(/setPriceTier\(null\)/);
  });

  it('offers the verify path on a server refusal and blocks it with unsaved changes', () => {
    expect(src).toContain('result.verificationRequired');
    expect(src).toContain("action: { label: PAID_LOCK_COPY.link");
    expect(src).toContain('identityVerificationHref(chapterPath)');
    expect(src).toContain('toast(PAID_LOCK_COPY.unsaved)');
  });

  it('shows the link result toast only after the server state is loaded, and no studio banner', () => {
    expect(src).toContain('loaded && isVerified !== null');
    expect(src).toContain('<LinkResultToast verified={isVerified} />');
    expect(src).not.toMatch(/배너|banner/i);
  });
});
