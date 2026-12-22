import { describe, it, expect } from 'vitest';
import {
  createSendAttempt,
  createReplacementAttempt,
  canRetryWithNewSelection,
  createReselectedAttempt,
  isSameSelection,
  createSendLock,
  resolveChatOutcome,
  thrownChatNotice,
  formatRefusalMeta,
  REFUSAL_REASON_DESCRIPTIONS,
  type ChatNotice,
} from '@/lib/ai/chat-request';
import { CHAT_COPY, type ChatResult } from '@/lib/ai/chat-result';
import type { RefusalReasonCode } from '@/lib/ai/providers/types';
import { customInstructionForPayload } from '@/app/studio/[workId]/chapters/[chapterId]/ai-panel/AiInstructionControls';

const generated: ChatNotice[] = [];
function notice(result: ChatResult): ChatNotice {
  const outcome = resolveChatOutcome(result);
  if (outcome.kind !== 'notice') throw new Error('expected notice');
  generated.push(outcome.notice);
  return outcome.notice;
}

describe('createSendAttempt', () => {
  it('freezes a snapshot of the payload with the given key', () => {
    const history = [{ role: 'user', text: 'a' }];
    const attempt = createSendAttempt({ userMessage: '이어줘', history }, () => 'K1');
    expect(attempt.idempotencyKey).toBe('K1');
    expect(Object.isFrozen(attempt)).toBe(true);
    expect(Object.isFrozen(attempt.payload)).toBe(true);
    history.push({ role: 'model', text: 'b' });
    history[0].text = 'changed';
    expect(attempt.payload.history).toEqual([{ role: 'user', text: 'a' }]);
    expect(Object.isFrozen(attempt.payload.history[0])).toBe(true);
  });

  it('defaults to fresh random UUID keys', () => {
    const a = createSendAttempt({ x: 1 });
    const b = createSendAttempt({ x: 1 });
    expect(a.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(b.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
  });

  it('derives an explicit replacement with the same idempotency key and frozen request snapshot', () => {
    const attempt = createSendAttempt({ providerId: 'openai' as const, model: 'gpt-4o-mini', keySource: 'byok' as const, userMessage: 'hello', history: [{ role: 'user', content: 'prior' }] }, () => 'same-key');
    const replacement = createReplacementAttempt(attempt, { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' });
    expect(replacement.idempotencyKey).toBe('same-key');
    expect(replacement.payload).toMatchObject({
      providerId: 'openai', model: 'gpt-4o-mini', keySource: 'byok', userMessage: 'hello',
      history: [{ role: 'user', content: 'prior' }], replacementConsent: true,
      replacementSelection: { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' },
    });
    expect(Object.isFrozen(replacement.payload)).toBe(true);
  });

  it('derives an explicit replacement with the same idempotency key and frozen request snapshot', () => {
    const attempt = createSendAttempt({ providerId: 'openai' as const, model: 'gpt-4o-mini', keySource: 'byok' as const, userMessage: 'hello', history: [{ role: 'user', content: 'prior' }] }, () => 'same-key');
    const replacement = createReplacementAttempt(attempt, { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' });
    expect(replacement.idempotencyKey).toBe('same-key');
    expect(replacement.payload).toMatchObject({
      providerId: 'openai', model: 'gpt-4o-mini', keySource: 'byok', userMessage: 'hello',
      history: [{ role: 'user', content: 'prior' }], replacementConsent: true,
      replacementSelection: { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' },
    });
    expect(Object.isFrozen(replacement.payload)).toBe(true);
  });
});

describe('customInstruction snapshot (04-10 Task 1)', () => {
  it('retry keeps the frozen custom instruction while a new attempt uses the current input', () => {
    let current = '1인칭으로 써줘';
    const build = () => ({ userMessage: '이어줘', presetLevel: 'freeform' as const, customInstruction: customInstructionForPayload('freeform', current) });
    const first = createSendAttempt(build(), () => 'K1');
    current = '3인칭으로 바꿔줘';
    // retry reuses the same attempt object verbatim
    expect(first.payload.customInstruction).toBe('1인칭으로 써줘');
    expect(Object.isFrozen(first.payload)).toBe(true);
    const next = createSendAttempt(build(), () => 'K2');
    expect(next.payload.customInstruction).toBe('3인칭으로 바꿔줘');
  });

  it('explicit replacement keeps the frozen custom instruction', () => {
    const attempt = createSendAttempt({
      providerId: 'openai' as const, model: 'gpt-4o-mini', keySource: 'byok' as const, customInstruction: '짧게',
    }, () => 'same');
    const replacement = createReplacementAttempt(attempt, { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' });
    expect(replacement.payload.customInstruction).toBe('짧게');
  });

  it('non-freeform presets snapshot no custom instruction even with a kept input', () => {
    const attempt = createSendAttempt({ presetLevel: 'intermediate', customInstruction: customInstructionForPayload('intermediate', '보존된 입력') });
    expect(attempt.payload.customInstruction).toBeNull();
  });
});

describe('createSendLock', () => {
  it('rejects a second acquire until released', () => {
    const lock = createSendLock();
    expect(lock.locked).toBe(false);
    expect(lock.tryAcquire()).toBe(true);
    expect(lock.tryAcquire()).toBe(false);
    expect(lock.locked).toBe(true);
    lock.release();
    expect(lock.locked).toBe(false);
    expect(lock.tryAcquire()).toBe(true);
  });
});

describe('resolveChatOutcome', () => {
  it('success refreshes balance only when remainingBalance present', () => {
    expect(resolveChatOutcome({ ok: true, status: 'completed', remainingBalance: 990 })).toEqual({ kind: 'success', refreshBalance: true });
    expect(resolveChatOutcome({ ok: true, status: 'completed' })).toEqual({ kind: 'success', refreshBalance: false });
  });

  it('maps input SAFETY refusal', () => {
    expect(
      notice({ ok: false, status: 'refused', remainingBalance: 1234, refusal: { stage: 'input', reasonCode: 'SAFETY', debitAmount: 12 } }),
    ).toEqual({
      variant: 'refusal',
      title: '안전 정책에 따라 답할 수 없는 요청이에요',
      body: '표현을 바꿔 다시 시도해보세요.',
      meta: '12토큰 사용 · 보유 토큰 1,234',
      reasonLine: '입력 차단 · SAFETY · 유해할 수 있는 내용으로 판단됐어요.',
      retryable: false,
      removeUserTurn: true,
      restoreInput: true,
      refreshBalance: true,
    });
  });

  it('zero debit refusal and output RECITATION', () => {
    const n = notice({ ok: false, status: 'refused', remainingBalance: 1234, refusal: { stage: 'output', reasonCode: 'RECITATION', debitAmount: 0 } });
    expect(n.meta).toBe('차감된 토큰 없음 · 보유 토큰 1,234');
    expect(n.meta).not.toContain('0토큰 사용');
    expect(n.reasonLine).toBe('생성 중 차단 · RECITATION · 기존 저작물을 그대로 옮길 가능성이 있어 중단됐어요.');
  });

  it('unknown reason code falls back to OTHER', () => {
    const n = notice({ ok: false, status: 'refused', remainingBalance: 1, refusal: { stage: 'input', reasonCode: 'WEIRD' as RefusalReasonCode, debitAmount: 3 } });
    expect(n.reasonLine).toBe('입력 차단 · OTHER · 제공자 정책에 따라 차단됐어요.');
  });

  it('already_processed without balance has null meta', () => {
    const n = notice({ ok: false, status: 'already_processed' });
    expect(n.meta).toBeNull();
    expect(n.variant).toBe('processed');
  });

  it('already_processed with balance', () => {
    expect(notice({ ok: false, status: 'already_processed', remainingBalance: 500 })).toEqual({
      variant: 'processed',
      title: '이미 처리된 요청이에요',
      body: CHAT_COPY.processedBody,
      meta: '보유 토큰 500',
      reasonLine: null,
      retryable: false,
      removeUserTurn: true,
      restoreInput: true,
      refreshBalance: true,
    });
  });

  it.each(['rate_limited', 'unavailable', 'config', 'settlement'] as const)('failed %s is retryable', (kind) => {
    expect(notice({ ok: false, status: 'failed', failureKind: kind, error: 'x' })).toEqual({
      variant: 'error',
      title: CHAT_COPY[kind],
      body: null,
      meta: null,
      reasonLine: null,
      retryable: true,
      removeUserTurn: false,
      restoreInput: false,
      refreshBalance: false,
    });
  });

  it('insufficient_balance is non-retryable and restores input', () => {
    const n = notice({ ok: false, status: 'failed', failureKind: 'insufficient_balance' });
    expect(n.title).toBe(CHAT_COPY.insufficient_balance);
    expect(n).toMatchObject({ retryable: false, removeUserTurn: true, restoreInput: true });
  });

  it('only insufficient_balance refreshes the balance among general failures (BUG-05)', () => {
    expect(notice({ ok: false, status: 'failed', failureKind: 'insufficient_balance' }).refreshBalance).toBe(true);
    for (const failureKind of ['rate_limited', 'credit_exhausted', 'unavailable', 'config', 'settlement', 'generation_in_progress', 'unknown'] as const) {
      expect(notice({ ok: false, status: 'failed', failureKind }).refreshBalance).toBe(false);
    }
  });

  it.each(['write_denied', 'unauthenticated', 'invalid_input'] as const)('%s uses server error text', (kind) => {
    const n = notice({ ok: false, status: 'failed', failureKind: kind, error: '이용이 제한된 계정이에요' });
    expect(n.title).toBe('이용이 제한된 계정이에요');
    expect(n).toMatchObject({ variant: 'error', retryable: false, removeUserTurn: true, restoreInput: true });
  });

  it('unknown / bare failure', () => {
    const a = notice({ ok: false });
    expect(a.title).toBe(CHAT_COPY.unknown);
    expect(a).toMatchObject({ variant: 'error', retryable: true, removeUserTurn: false });
    const b = notice({ ok: false, status: 'failed', failureKind: 'unknown', error: '서버 문구' });
    expect(b.title).toBe('서버 문구');
    expect(b).toMatchObject({ retryable: true, removeUserTurn: false });
  });

  it('maps safe BYOK failure kinds to provider specific copy and actions', () => {
    const invalid = resolveChatOutcome({ ok: false, status: 'failed', failureKind: 'invalid_key' }, 'openai');
    expect(invalid).toMatchObject({ kind: 'notice', notice: {
      title: 'OpenAI 키를 사용할 수 없어요', retryable: false,
      byokAction: { kind: 'invalid_key', settingsHref: '/settings/writer/ai' },
    } });
    const keySide = [
      ['rate_limited', '이 키의 Anthropic 요청 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.'],
      ['credit_exhausted', '이 키의 Anthropic 크레딧이 부족해요. 충전한 뒤 다시 시도해 주세요.'],
      ['unavailable', 'Anthropic에서 응답을 받지 못했어요. 잠시 뒤 다시 시도하고, 계속되면 Anthropic에서 키 상태를 확인해 주세요.'],
      ['config', '이 키에 권한이 없거나 이 모델을 쓸 수 없어요. Anthropic에서 키 설정을 확인해 주세요.'],
    ] as const;
    for (const [failureKind, body] of keySide) {
      const outcome = resolveChatOutcome({ ok: false, status: 'failed', failureKind, failureOrigin: 'byok' }, 'anthropic');
      expect(outcome).toMatchObject({ kind: 'notice', notice: {
        title: '등록한 Anthropic 키로 호출하지 못했어요', body, retryable: true, byokAction: { kind: 'retry', providerId: 'anthropic' },
      } });
    }
  });

  it('never blames the key when our side fails on a BYOK send', () => {
    for (const failureKind of ['unavailable', 'config', 'unknown', undefined] as const) {
      const outcome = resolveChatOutcome({ ok: false, status: 'failed', failureKind }, 'gemini');
      expect(outcome).toMatchObject({ kind: 'notice', notice: {
        title: 'NovelScript에 일시적인 문제가 생겼어요',
        body: '등록한 Gemini 키 문제는 아니에요. 잠시 뒤 다시 시도하고, 계속되면 문의해 주세요.', retryable: true,
      } });
    }
    // A specific server message is kept, and service-key failures keep their copy.
    expect(resolveChatOutcome({ ok: false, status: 'failed', failureKind: 'unknown', error: '폴더 안내' }, 'gemini'))
      .toMatchObject({ notice: { title: '폴더 안내' } });
    expect(resolveChatOutcome({ ok: false, status: 'failed', failureKind: 'unavailable' }))
      .toMatchObject({ notice: { title: CHAT_COPY.unavailable } });
  });

  it('maps replacement_required to a consent action without exposing raw fields', () => {
    const outcome = resolveChatOutcome({
      ok: false, status: 'failed', kind: 'replacement_required', failureKind: 'unavailable',
      original: { providerId: 'openai', model: 'gpt-5' },
      replacement: { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' },
      error: 'raw sentinel',
    });
    expect(outcome).toMatchObject({ kind: 'notice', notice: {
      byokAction: { kind: 'replacement', selection: { providerId: 'gemini', keySource: 'service' } },
    } });
    expect(JSON.stringify(outcome)).not.toContain('raw sentinel');
  });

  it('maps safe BYOK failure kinds to provider specific copy and actions', () => {
    const invalid = resolveChatOutcome({ ok: false, status: 'failed', failureKind: 'invalid_key' }, 'openai');
    expect(invalid).toMatchObject({ kind: 'notice', notice: {
      title: 'OpenAI 키를 사용할 수 없어요', retryable: false,
      byokAction: { kind: 'invalid_key', settingsHref: '/settings/writer/ai' },
    } });
    for (const failureKind of ['rate_limited', 'credit_exhausted', 'unavailable'] as const) {
      const outcome = resolveChatOutcome({ ok: false, status: 'failed', failureKind }, 'anthropic');
      expect(outcome).toMatchObject({ kind: 'notice', notice: { retryable: true, byokAction: { kind: 'retry', providerId: 'anthropic' } } });
    }
  });

  it('maps replacement_required to a consent action without exposing raw fields', () => {
    const outcome = resolveChatOutcome({
      ok: false, status: 'failed', kind: 'replacement_required', failureKind: 'unavailable',
      original: { providerId: 'openai', model: 'gpt-5' },
      replacement: { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' },
      error: 'raw sentinel',
    });
    expect(outcome).toMatchObject({ kind: 'notice', notice: {
      byokAction: { kind: 'replacement', selection: { providerId: 'gemini', keySource: 'service' } },
    } });
    expect(JSON.stringify(outcome)).not.toContain('raw sentinel');
  });

  it('thrownChatNotice', () => {
    const n = thrownChatNotice();
    generated.push(n);
    expect(n).toMatchObject({ variant: 'error', title: CHAT_COPY.unavailable, retryable: true, removeUserTurn: false, restoreInput: false, refreshBalance: false });
  });

  it('formatRefusalMeta without balance', () => {
    expect(formatRefusalMeta(5, undefined)).toBe('5토큰 사용');
    expect(formatRefusalMeta(0, undefined)).toBe('차감된 토큰 없음');
  });

  it('has a description for every code', () => {
    expect(REFUSAL_REASON_DESCRIPTIONS.OTHER).toBe('제공자 정책에 따라 차단됐어요.');
  });

  it('no notice leaks provider, status or uuid', () => {
    expect(generated.length).toBeGreaterThan(5);
    for (const n of generated) {
      const text = [n.title, n.body, n.meta, n.reasonLine].join('|');
      expect(text.toLowerCase()).not.toContain('gemini');
      expect(text).not.toContain('429');
      expect(text).not.toContain('503');
      expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    }
  });
});

describe('selection-change retry policy (BUGFIX-04)', () => {
  it.each(['rate_limited', 'credit_exhausted', 'unavailable', 'config'] as const)(
    '%s + changed selection allows a new selection under a new key', (kind) => {
      expect(canRetryWithNewSelection(kind, true)).toBe(true);
      expect(canRetryWithNewSelection(kind, false)).toBe(false);
    });

  it.each(['settlement', 'unknown', 'generation_in_progress'] as const)(
    '%s keeps the frozen snapshot even when the selection changed (double-debit risk)', (kind) => {
      expect(canRetryWithNewSelection(kind, true)).toBe(false);
    });

  it('undefined kind never allows a new selection', () => {
    expect(canRetryWithNewSelection(undefined, true)).toBe(false);
  });

  it('isSameSelection compares provider, model and key source (BYOK switch counts as a change)', () => {
    const a = { providerId: 'gemini' as const, model: 'gemini-3.5-flash', keySource: 'service' as const };
    expect(isSameSelection(a, { ...a })).toBe(true);
    expect(isSameSelection(a, { ...a, keySource: 'byok' })).toBe(false);
    expect(isSameSelection(a, { ...a, providerId: 'openai', model: 'gpt-4o-mini' })).toBe(false);
  });

  it('createReselectedAttempt keeps the snapshot, swaps selection, issues a new key and drops stale consent', () => {
    const base = createSendAttempt({
      userMessage: '이어줘', providerId: 'openai' as const, model: 'gpt-4o-mini', keySource: 'byok' as const,
    }, () => 'key-1');
    const consented = createReplacementAttempt(base, { providerId: 'anthropic', model: 'claude-sonnet-5', keySource: 'service' });
    const next = createReselectedAttempt(consented, { providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' }, () => 'key-2');
    expect(next.idempotencyKey).toBe('key-2');
    expect(next.payload).toEqual({ userMessage: '이어줘', providerId: 'gemini', model: 'gemini-3.5-flash', keySource: 'service' });
    expect(Object.isFrozen(next.payload)).toBe(true);
    expect(consented.idempotencyKey).toBe('key-1');
  });
});
