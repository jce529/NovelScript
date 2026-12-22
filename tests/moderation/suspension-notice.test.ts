import { describe, expect, it } from 'vitest';
import { suspensionActive, suspensionPeriodLine } from '@/components/moderation/suspension-notice';

// Phase 29 O4 (2026-12-22, 안 B): the suspension dialog copy and when it still applies.
describe('suspension dialog helpers', () => {
  it('states the Seoul end time for a timed suspension', () => {
    expect(suspensionPeriodLine({ permanent: false, sanctionedUntil: '2026-12-29T06:00:00.000Z' }))
      .toBe('2026. 12. 29. 오후 3:00까지 글쓰기·좋아요·구매·댓글·구독을 할 수 없어요.');
  });

  it('says until released for a permanent suspension', () => {
    expect(suspensionPeriodLine({ permanent: true, sanctionedUntil: null }))
      .toBe('운영팀이 해제할 때까지 글쓰기·좋아요·구매·댓글·구독을 할 수 없어요.');
  });

  it('is active until the end time and always when permanent', () => {
    const base = { sanctionId: 's', publicReason: null };
    const until = '2026-12-29T06:00:00.000Z';
    const end = new Date(until).getTime();
    expect(suspensionActive({ ...base, permanent: false, sanctionedUntil: until }, end - 1)).toBe(true);
    expect(suspensionActive({ ...base, permanent: false, sanctionedUntil: until }, end)).toBe(false);
    expect(suspensionActive({ ...base, permanent: true, sanctionedUntil: null }, end + 1e9)).toBe(true);
    expect(suspensionActive(null, end)).toBe(false);
  });
});
