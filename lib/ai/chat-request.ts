/** Client-safe chat send lifecycle (COST-01) + ChatResult -> notice mapping (UI-SPEC §1-2). */
import { CHAT_COPY, type ChatFailureKind, type ChatResult } from '@/lib/ai/chat-result';
import { REFUSAL_REASON_CODES, type RefusalReasonCode } from '@/lib/ai/providers/types';
import type { ProviderId } from '@/lib/ai/providers/types';
import type { KeySource } from '@/lib/ai/providers/selection';
import { PROVIDER_MODELS } from '@/lib/ai/providers/catalog';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

export interface SendAttempt<P> {
  readonly idempotencyKey: string;
  readonly payload: Readonly<P>;
}

function deepFreeze(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
}

/** One writer send = one frozen attempt. Retry reuses the same object; a new send creates a new one. */
export function createSendAttempt<P>(
  payload: P,
  newKey: () => string = () => crypto.randomUUID(),
): SendAttempt<P> {
  const snapshot = structuredClone(payload);
  deepFreeze(snapshot);
  return Object.freeze({ idempotencyKey: newKey(), payload: snapshot });
}

export interface SendLock {
  tryAcquire(): boolean;
  release(): void;
  readonly locked: boolean;
}

/** Synchronous lock: a second acquire in the same event turn (double click / Enter) is rejected. */
export function createSendLock(): SendLock {
  let locked = false;
  return {
    tryAcquire() {
      if (locked) return false;
      locked = true;
      return true;
    },
    release() {
      locked = false;
    },
    get locked() {
      return locked;
    },
  };
}

export const REFUSAL_REASON_DESCRIPTIONS: Record<RefusalReasonCode, string> = {
  SAFETY: '유해할 수 있는 내용으로 판단됐어요.',
  PROHIBITED_CONTENT: '제공자가 금지한 유형의 내용으로 판단됐어요.',
  BLOCKLIST: '차단 목록에 있는 표현이 포함됐어요.',
  SPII: '민감한 개인정보가 포함된 것으로 판단됐어요.',
  RECITATION: '기존 저작물을 그대로 옮길 가능성이 있어 중단됐어요.',
  IMAGE_SAFETY: '제공자 이미지 정책에 따라 차단됐어요.',
  IMAGE_PROHIBITED_CONTENT: '제공자 이미지 정책에 따라 차단됐어요.',
  IMAGE_RECITATION: '제공자 이미지 정책에 따라 차단됐어요.',
  OTHER: '제공자 정책에 따라 차단됐어요.',
};

export type NoticeVariant = 'refusal' | 'processed' | 'error';

export interface ChatNotice {
  variant: NoticeVariant;
  title: string;
  body: string | null;
  meta: string | null;
  reasonLine: string | null;
  retryable: boolean;
  removeUserTurn: boolean;
  restoreInput: boolean;
  refreshBalance: boolean;
  /** Explicit next action for safe BYOK outcomes; absent for legacy service notices. */
  byokAction?:
    | { kind: 'invalid_key'; settingsHref: typeof DASHBOARD_ROUTES.writerAi.href }
    | { kind: 'retry'; providerId: ProviderId }
    | { kind: 'replacement'; selection: { providerId: ProviderId; model: string; keySource: 'service' } | null; original: { providerId: ProviderId; model: string } };
}

export type ChatOutcome =
  | { kind: 'success'; refreshBalance: boolean }
  | { kind: 'notice'; notice: ChatNotice };

/** Derive a new frozen attempt for explicit service-key consent, preserving identity and content. */
export function createReplacementAttempt<P extends { providerId: ProviderId; model: string; keySource: KeySource }>(
  attempt: SendAttempt<P>, selection: { providerId: ProviderId; model: string; keySource: 'service' },
): SendAttempt<P & { replacementConsent: true; replacementSelection: typeof selection }> {
  const payload = structuredClone(attempt.payload) as P & { replacementConsent: true; replacementSelection: typeof selection };
  Object.assign(payload, { replacementConsent: true, replacementSelection: { ...selection } });
  deepFreeze(payload);
  return Object.freeze({ idempotencyKey: attempt.idempotencyKey, payload });
}

/**
 * Failure kinds where the provider call is known not to have been settled, so a retry may carry a
 * different model selection under a NEW idempotency key without double-debit risk (BUGFIX-04).
 * settlement / unknown / generation_in_progress are ambiguous: the first attempt may already have
 * been charged or still be running, so those retries must replay the frozen snapshot and key.
 */
const NEW_SELECTION_RETRY_KINDS: ReadonlySet<ChatFailureKind> = new Set<ChatFailureKind>([
  'rate_limited',
  'credit_exhausted',
  'unavailable',
  'config',
]);

export interface RetrySelection { providerId: ProviderId; model: string; keySource: KeySource }

export function isSameSelection(a: RetrySelection, b: RetrySelection): boolean {
  return a.providerId === b.providerId && a.model === b.model && a.keySource === b.keySource;
}

/** True only when the writer changed the selection AND the failure is one that never settled. */
export function canRetryWithNewSelection(kind: ChatFailureKind | undefined, selectionChanged: boolean): boolean {
  return selectionChanged && kind !== undefined && NEW_SELECTION_RETRY_KINDS.has(kind);
}

/**
 * New attempt for a safe selection change: same message/context snapshot, current selection,
 * NEW idempotency key. Any earlier explicit service-key replacement consent is dropped because it
 * applied to the previous selection. (createReplacementAttempt keeps the key — consent flow only.)
 */
export function createReselectedAttempt<P extends RetrySelection>(
  attempt: SendAttempt<P>, selection: RetrySelection, newKey?: () => string,
): SendAttempt<P> {
  const payload = structuredClone(attempt.payload) as P & { replacementConsent?: unknown; replacementSelection?: unknown };
  delete payload.replacementConsent;
  delete payload.replacementSelection;
  Object.assign(payload, { providerId: selection.providerId, model: selection.model, keySource: selection.keySource });
  return createSendAttempt<P>(payload, newKey);
}

export function formatTokens(n: number): string {
  return n.toLocaleString('ko-KR');
}

export function formatRefusalMeta(debitAmount: number, balance: number | undefined): string | null {
  const usagePart = debitAmount > 0 ? `${formatTokens(debitAmount)}토큰 사용` : '차감된 토큰 없음';
  const balancePart = balance === undefined ? null : `보유 토큰 ${formatTokens(balance)}`;
  return balancePart === null ? usagePart : `${usagePart} · ${balancePart}`;
}

function normalizeReasonCode(raw: string): RefusalReasonCode {
  return (REFUSAL_REASON_CODES as readonly string[]).includes(raw) ? (raw as RefusalReasonCode) : 'OTHER';
}

const RETRYABLE_KINDS: ReadonlySet<ChatFailureKind> = new Set<ChatFailureKind>([
  'rate_limited',
  'credit_exhausted',
  'unavailable',
  'config',
  'settlement',
  'generation_in_progress',
  'unknown',
]);

const COPY_TITLE_KINDS: ReadonlySet<ChatFailureKind> = new Set<ChatFailureKind>([
  'rate_limited',
  'unavailable',
  'config',
  'settlement',
  'insufficient_balance',
  'generation_in_progress',
]);

const BYOK_PROVIDER_LABEL: Record<ProviderId, string> = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' };

export function resolveChatOutcome(result: ChatResult, providerId?: ProviderId): ChatOutcome {
  if (result.ok) {
    return { kind: 'success', refreshBalance: result.remainingBalance !== undefined };
  }

  if (result.status === 'refused' && result.refusal) {
    const code = normalizeReasonCode(result.refusal.reasonCode);
    const stageLabel = result.refusal.stage === 'input' ? '입력 차단' : '생성 중 차단';
    return {
      kind: 'notice',
      notice: {
        variant: 'refusal',
        title: CHAT_COPY.refusedTitle,
        body: CHAT_COPY.refusedBody,
        meta: formatRefusalMeta(result.refusal.debitAmount, result.remainingBalance),
        reasonLine: `${stageLabel} · ${code} · ${REFUSAL_REASON_DESCRIPTIONS[code]}`,
        retryable: false,
        removeUserTurn: true,
        restoreInput: true,
        refreshBalance: true,
      },
    };
  }

  if (result.status === 'already_processed') {
    return {
      kind: 'notice',
      notice: {
        variant: 'processed',
        title: CHAT_COPY.processedTitle,
        body: CHAT_COPY.processedBody,
        meta: result.remainingBalance === undefined ? null : `보유 토큰 ${formatTokens(result.remainingBalance)}`,
        reasonLine: null,
        retryable: false,
        removeUserTurn: true,
        restoreInput: true,
        refreshBalance: true,
      },
    };
  }

  if (result.kind === 'replacement_required' && result.original) {
    const label = BYOK_PROVIDER_LABEL[result.original.providerId];
    const modelName = PROVIDER_MODELS[result.original.providerId].find((model) => model.id === result.original!.model)?.displayName ?? result.original.model;
    const replacement = result.replacement ?? null;
    const replacementName = replacement && (PROVIDER_MODELS[replacement.providerId].find((model) => model.id === replacement.model)?.displayName ?? replacement.model);
    const sameModel = result.original.providerId === replacement?.providerId && result.original.model === replacement.model;
    return { kind: 'notice', notice: {
      variant: 'error', title: `선택한 ${label} 키를 사용할 수 없어요`,
      body: !replacement
        ? '지금은 대신 보낼 수 있는 서비스 키 모델이 없어요. 설정에서 키를 확인하거나 다른 모델을 골라 주세요.'
        : sameModel
        ? `${modelName} [서비스 키]로 대신 보낼 수 있어요. 이 경우 지갑 토큰이 차감돼요.`
        : `${modelName} 모델은 서비스 키로 제공되지 않아요. ${replacementName} [서비스 키]로 대신 보낼 수 있고, 이 경우 지갑 토큰이 차감돼요.`,
      meta: null, reasonLine: null, retryable: false, removeUserTurn: true, restoreInput: true,
      refreshBalance: false,
      byokAction: { kind: 'replacement', selection: replacement, original: result.original },
    } };
  }

  const kind: ChatFailureKind = result.failureKind ?? 'unknown';
  const label = providerId ? BYOK_PROVIDER_LABEL[providerId] : '';
  if (providerId && (kind === 'invalid_key' || kind === 'rate_limited' || kind === 'credit_exhausted' || result.failureOrigin === 'byok')) {
    // The writer's key / vendor account side: name the key and say what to do about it.
    const invalid = kind === 'invalid_key';
    const body = kind === 'rate_limited' ? `이 키의 ${label} 요청 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.`
      : kind === 'credit_exhausted' ? `이 키의 ${label} 크레딧이 부족해요. 충전한 뒤 다시 시도해 주세요.`
      : kind === 'config' ? `이 키에 권한이 없거나 이 모델을 쓸 수 없어요. ${label}에서 키 설정을 확인해 주세요.`
      : `${label}에서 응답을 받지 못했어요. 잠시 뒤 다시 시도하고, 계속되면 ${label}에서 키 상태를 확인해 주세요.`;
    return { kind: 'notice', notice: {
      variant: 'error',
      title: invalid ? `${label} 키를 사용할 수 없어요` : `등록한 ${label} 키로 호출하지 못했어요`,
      body: invalid ? '키가 유효하지 않거나 폐기됐어요. 설정에서 키를 확인하고 다시 등록해 주세요. 이 키는 검증 실패로 표시했어요.' : body,
      meta: null, reasonLine: null,
      retryable: !invalid, removeUserTurn: invalid, restoreInput: invalid, refreshBalance: false,
      byokAction: invalid ? { kind: 'invalid_key', settingsHref: DASHBOARD_ROUTES.writerAi.href } : { kind: 'retry', providerId },
    } };
  }
  if (providerId && (kind === 'unavailable' || kind === 'config' || (kind === 'unknown' && (!result.error || result.error === CHAT_COPY.unknown)))) {
    // Our side failed while the writer's own key was selected: never blame the key or its vendor.
    return { kind: 'notice', notice: {
      variant: 'error', title: 'NovelScript에 일시적인 문제가 생겼어요',
      body: `등록한 ${label} 키 문제는 아니에요. 잠시 뒤 다시 시도하고, 계속되면 문의해 주세요.`,
      meta: null, reasonLine: null, retryable: true, removeUserTurn: false, restoreInput: false, refreshBalance: false,
      byokAction: { kind: 'retry', providerId },
    } };
  }
  const retryable = RETRYABLE_KINDS.has(kind);
  const title = COPY_TITLE_KINDS.has(kind)
    ? CHAT_COPY[kind as keyof typeof CHAT_COPY]
    : (result.error ?? CHAT_COPY.unknown);
  return {
    kind: 'notice',
    notice: {
      variant: 'error',
      title,
      body: null,
      meta: null,
      reasonLine: null,
      retryable,
      removeUserTurn: !retryable,
      restoreInput: !retryable,
      // Blocked for lack of balance: the gauge must show the balance that caused the block (BUG-05).
      refreshBalance: kind === 'insufficient_balance',
    },
  };
}

/** Notice for a chatAction call that threw (network / server crash). */
export function thrownChatNotice(): ChatNotice {
  return {
    variant: 'error',
    title: CHAT_COPY.unavailable,
    body: null,
    meta: null,
    reasonLine: null,
    retryable: true,
    removeUserTurn: false,
    restoreInput: false,
    refreshBalance: false,
  };
}
