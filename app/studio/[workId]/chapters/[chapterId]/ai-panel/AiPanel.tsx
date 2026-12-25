'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { ModelPicker, PICKER_ERROR_MESSAGE, PICKER_LOADING_MESSAGE } from '@/components/ai/model-picker';
import { useServiceAvailability, type ServiceAvailabilityStatus } from '@/lib/ai/providers/use-service-availability';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { GENRES } from '@/lib/works/genres';
import {
  STYLE_PRESETS, DEFAULT_STYLE_PRESET, compactChatHistory,
  type StylePresetId, type PresetLevel, type DocumentProposal,
} from '@/lib/ai/prompt';
import type { ProviderId } from '@/lib/ai/providers/types';
import { PROVIDER_MODELS } from '@/lib/ai/providers/catalog';
import { buildModelChoices, encodeSelection, KEY_SOURCE_LABEL, type ByokModelMap, type DefaultFallback, type KeySource, type Selection } from '@/lib/ai/providers/selection';
import { computeDebitAmount } from '@/lib/ai/cost';
import { GEMINI_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/gemini/cost';
import { OPENAI_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/openai/cost';
import { ANTHROPIC_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/anthropic/cost';
import {
  createSendAttempt, createSendLock, resolveChatOutcome, thrownChatNotice, createReplacementAttempt,
  canRetryWithNewSelection, createReselectedAttempt, isSameSelection,
  type ChatNotice, type SendAttempt,
} from '@/lib/ai/chat-request';
import { cappedPresentation, type CappedReason, type ChatFailureKind, type ChatResult } from '@/lib/ai/chat-result';
import type { KbCategory } from '@/lib/kb/categories';
import { chatAction } from '../actions';
import { loadAiWalletStatusAction } from '@/app/studio/ai-wallet-actions';
import {
  createWalletRefreshController, shouldRefreshWalletAfterChat, shouldRefreshWalletOnKeySourceChange,
  type WalletRefreshController, type WalletRefreshTrigger, type WalletStatusState,
} from '@/lib/ai/wallet-refresh';
import { WalletBalanceGauge } from './WalletBalanceGauge';
import { ChatMessageBubble } from './ChatMessageBubble';
import { AiPanelNotice } from './AiPanelNotice';
import { DefaultFallbackNotice } from './DefaultFallbackNotice';
import { SaveDocumentPlanModal } from './SaveDocumentPlanModal';
import { UploadFilesDialog } from './UploadFilesDialog';
import type { ChatAttachment } from '@/lib/ai/attachments';
import { AiInstructionControls, customInstructionForPayload } from './AiInstructionControls';
import { SystemInstructionModal } from './SystemInstructionModal';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

const PROVIDER_LABELS: Record<ProviderId, string> = { gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Anthropic' };

export interface MentionedNode {
  id: string;
  name: string;
  category: string;
}

export interface AiPanelProps {
  workId: string;
  /** 회차 편집기에서는 chapterId, 설정 문서 편집기에서는 nodeId를 넘긴다. */
  chapterId?: string;
  nodeId?: string;
  defaultProviderId: ProviderId;
  defaultModel: string;
  defaultKeySource: KeySource;
  /** 계정 기본 모델이 대체됐을 때의 이유(BUG-02). 없으면 대체 없음. */
  defaultFallback?: DefaultFallback | null;
  byokModels: ByokModelMap;
  /** Current editor textarea content (chapter body or 설정 문서) — used as precedingText for cost estimate + generation. */
  content: string;
  /** Work's own genre (Phase 2 D-04) — D-07's default. null falls back to GENRES[0]. */
  defaultGenre: string | null;
  mentionedNodes: MentionedNode[];
  onRemoveMention: (id: string) => void;
  /** A chat turn's proposed document was saved — add it to the mention list immediately. */
  onAddMention: (node: { id: string; name: string; category: KbCategory }) => void;
  /** D-10 accept: caller (page.tsx, Plan 04-06) inserts `text` at the textarea's cursor. */
  onInsertText: (text: string) => void;
}

const STYLE_IDS = Object.keys(STYLE_PRESETS) as StylePresetId[];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  draft?: string | null;
  proposal?: DocumentProposal | null;
  savedNodeId?: string;
  wasCapped?: boolean;
  /** 11-11 contract: why the reply stopped at the output limit (bubble copy); absent → balance copy. */
  cappedReason?: CappedReason;
  /** 이 응답을 만든 provider·모델 — 모델 선택은 전송 후 기본값으로 돌아가므로 재생성에는 이 값을 쓴다. */
  providerId?: ProviderId;
  model?: string;
  keySource?: KeySource;
}

/** Frozen snapshot of everything one send needs — retry replays it verbatim (UI-SPEC §1). */
interface SendPayload {
  userTurnId: string;
  userMessage: string;
  history: ChatMessage[];
  providerId: ProviderId;
  model: string;
  keySource: KeySource;
  genre: string;
  presetLevel: PresetLevel;
  /** 04-10: freeform-only instruction captured at send time; retry replays it verbatim. */
  customInstruction: string | null;
  styleId: StylePresetId;
  mentionedNodeIds: string[];
  precedingText: string;
  attachments: ChatAttachment[];
  replacementConsent?: boolean;
  replacementSelection?: { providerId: ProviderId; model: string; keySource: 'service' };
}

/** The selection a send attempt will actually call: an explicit service-key replacement wins
 * over the frozen original selection. Never the current UI selection. */
export function attemptSelection(p: Pick<SendPayload, 'providerId' | 'model' | 'keySource' | 'replacementSelection'>): Selection {
  return p.replacementSelection ?? { providerId: p.providerId, model: p.model, keySource: p.keySource };
}

export const RETRY_KEEPS_FROZEN_MESSAGE = '이전 요청의 처리 여부가 확실하지 않아 처음 고른 모델로 다시 보내요. 바꾼 모델은 새 메시지부터 적용돼요.';

export const SELECTION_UNAVAILABLE_MESSAGE = '선택한 모델의 서비스 키를 지금 쓸 수 없어요. 다른 모델을 고르거나 키 관리에서 확인해 주세요.';

/** Why a selection cannot be sent right now (null = usable). BYOK never depends on service availability. */
export function selectionBlockReason(status: ServiceAvailabilityStatus, usable: boolean): string | null {
  if (usable) return null;
  if (status === 'loading') return PICKER_LOADING_MESSAGE;
  if (status === 'error') return PICKER_ERROR_MESSAGE;
  return SELECTION_UNAVAILABLE_MESSAGE;
}

export function AiPanel({ workId, chapterId, nodeId, content, defaultGenre, defaultProviderId, defaultModel, defaultKeySource, defaultFallback, byokModels, mentionedNodes, onRemoveMention, onAddMention, onInsertText }: AiPanelProps) {
  const [providerId, setProviderId] = useState<ProviderId>(defaultProviderId);
  const [model, setModel] = useState<string>(defaultModel);
  const [keySource, setKeySource] = useState<KeySource>(defaultKeySource);
  // 10-08 contract: service rows follow the real service-key availability; BYOK rows are independent.
  const { availability, status: availabilityStatus, reload: reloadAvailability, canUseSelection } = useServiceAvailability();
  const modelChoices = buildModelChoices(byokModels, availability ?? undefined);
  // Set when a retry / explicit replacement was blocked because its ACTUAL selection is unusable.
  const [attemptBlockedReason, setAttemptBlockedReason] = useState<string | null>(null);
  // 대체 동의·다른 모델 선택·배너 닫기 중 하나가 일어나면 해소된다(이번 패널 세션만, 계정 기본값은 그대로).
  const [fallbackResolved, setFallbackResolved] = useState(false);
  // 계정 기본값 박스는 대체된 값이 아니라 작가가 실제로 설정한 값을 보여 준다.
  const accountDefault = defaultFallback?.original ?? { providerId: defaultProviderId, model: defaultModel, keySource: defaultKeySource };
  const consentPending = Boolean(defaultFallback?.requiresConsent) && !fallbackResolved;
  const [genre, setGenre] = useState<string>(defaultGenre ?? GENRES[0]);
  const [presetLevel, setPresetLevel] = useState<PresetLevel>('intermediate');
  // Kept across preset switches; only freeform sends include it (customInstructionForPayload).
  const [customInstruction, setCustomInstruction] = useState('');
  const [systemInstructionOpen, setSystemInstructionOpen] = useState(false);
  const [styleId, setStyleId] = useState<StylePresetId>(DEFAULT_STYLE_PRESET);
  const [isGenerating, setIsGenerating] = useState(false);
  const [modalMessageId, setModalMessageId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const lockRef = useRef(createSendLock());
  const failedAttemptRef = useRef<SendAttempt<SendPayload> | null>(null);
  // Why the stored attempt failed — decides whether a retry may carry a changed model selection.
  const failedKindRef = useRef<ChatFailureKind>('unknown');
  const noticeSeqRef = useRef(0);
  const [notice, setNotice] = useState<{ id: string; notice: ChatNotice } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const settingsLinkRef = useRef<HTMLAnchorElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const focusInputAfterFallbackRef = useRef(false);
  // 04-11: read-only wallet gauge state. The controller drops stale responses and goes inert on unmount/workId change.
  const [walletStatus, setWalletStatus] = useState<WalletStatusState>({ kind: 'loading' });
  const walletControllerRef = useRef<WalletRefreshController | null>(null);

  function refreshWallet(trigger: WalletRefreshTrigger) {
    if (!walletControllerRef.current || walletControllerRef.current.disposed) {
      walletControllerRef.current = createWalletRefreshController({ load: loadAiWalletStatusAction, apply: setWalletStatus });
    }
    void walletControllerRef.current.refresh(trigger);
  }

  useEffect(() => {
    refreshWallet('mount');
    const onFocus = () => refreshWallet('focus');
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      walletControllerRef.current?.dispose();
      walletControllerRef.current = null;
    };
  }, [workId]);

  // BUG-05: every byok -> service path (model picker, replacement consent) re-reads the wallet silently.
  // The ref starts at the initial value, so the first render never adds a second read to 'mount'.
  const previousKeySourceRef = useRef<KeySource>(keySource);
  useEffect(() => {
    const previous = previousKeySourceRef.current;
    previousKeySourceRef.current = keySource;
    if (shouldRefreshWalletOnKeySourceChange(previous, keySource)) refreshWallet('keySource');
  }, [keySource]);

  const currentSelectionBlockReason = selectionBlockReason(availabilityStatus, canUseSelection({ providerId, model, keySource }));
  const selectionBlockedMessage = currentSelectionBlockReason ?? attemptBlockedReason;

  const mentionedNodeIds = mentionedNodes.map((n) => n.id);
  const pricingTable = providerId === 'openai' ? OPENAI_PRICING_USD_PER_MILLION
    : providerId === 'anthropic' ? ANTHROPIC_PRICING_USD_PER_MILLION
    : GEMINI_PRICING_USD_PER_MILLION;
  const exampleCost = computeDebitAmount({ pricing: pricingTable[model], promptTokenCount: 1000, candidatesTokenCount: 1000 });

  useEffect(() => {
    chatLogRef.current?.scrollTo({ top: chatLogRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isGenerating]);

  useEffect(() => {
    if (!notice) return;
    if (notice.notice.byokAction?.kind === 'invalid_key') settingsLinkRef.current?.focus();
    else if (notice.notice.byokAction?.kind === 'replacement') cancelButtonRef.current?.focus();
    else if (notice.notice.variant === 'error' && notice.notice.retryable) retryButtonRef.current?.focus();
    else inputRef.current?.focus();
  }, [notice]);

  // 동의·닫기로 카드가 사라지면 포커스를 입력창으로 옮긴다(동의 전에는 입력창이 비활성이라 렌더 뒤에 옮긴다).
  // 모델 선택기로 해소한 경우에는 선택기가 포커스를 유지한다.
  useEffect(() => {
    if (!fallbackResolved || !focusInputAfterFallbackRef.current) return;
    focusInputAfterFallbackRef.current = false;
    inputRef.current?.focus();
  }, [fallbackResolved]);

  function handleFallbackConsent() {
    if (!defaultFallback) return;
    // 패널을 연 뒤 키가 무효가 된 경우 선택은 아직 BYOK다. 동의한 대체 모델로 실제 선택을 맞춘다.
    setProviderId(defaultFallback.suggested.providerId);
    setModel(defaultFallback.suggested.model);
    setKeySource(defaultFallback.suggested.keySource);
    setAttemptBlockedReason(null);
    handleFallbackDismiss();
  }

  function handleFallbackDismiss() {
    focusInputAfterFallbackRef.current = true;
    setFallbackResolved(true);
  }

  /** Snapshots the CURRENT panel state for one send. `history` is every PRIOR
   * turn (not including `userMessage`) — passed explicitly so 다시 생성하기 can
   * replay a truncated history without a stale-closure race. */
  function buildPayload(userMessage: string, history: ChatMessage[]): SendPayload {
    return {
      userTurnId: crypto.randomUUID(),
      userMessage, history, providerId, model, keySource, genre, presetLevel, styleId, mentionedNodeIds,
      customInstruction: customInstructionForPayload(presetLevel, customInstruction),
      precedingText: content,
      attachments,
    };
  }

  function showNotice(n: ChatNotice) {
    noticeSeqRef.current += 1;
    // DOM id never includes the idempotency key.
    setNotice({ id: `ai-notice-${noticeSeqRef.current}`, notice: n });
  }

  /** Runs one send attempt — the ONLY entry point for talking to the AI.
   * The lock is taken synchronously before any await so a double click or
   * Enter burst issues exactly one chatAction. */
  async function runAttempt(attempt: SendAttempt<SendPayload>) {
    const p = attempt.payload;
    // Guard the selection this attempt will really call (frozen snapshot or explicit replacement),
    // before taking the lock. Blocked: keep the attempt/notice for a later retry, change nothing.
    const actual = attemptSelection(p);
    const blocked = selectionBlockReason(availabilityStatus, canUseSelection(actual));
    if (blocked) {
      setAttemptBlockedReason(blocked);
      return;
    }
    if (!lockRef.current.tryAcquire()) return;
    setAttemptBlockedReason(null);
    setNotice(null);
    const base: ChatMessage[] = [...p.history, { id: p.userTurnId, role: 'user' as const, text: p.userMessage }];
    setMessages(base);
    setIsGenerating(true);

    let result: ChatResult | null = null;
    try {
      result = await chatAction({
        workId, chapterId, nodeId,
        attachments: p.attachments,
        providerId: p.providerId,
        model: p.model,
        keySource: p.keySource,
        mentionedNodeIds: [...p.mentionedNodeIds],
        presetLevel: p.presetLevel,
        customInstruction: p.customInstruction,
        styleId: p.styleId,
        genre: p.genre,
        precedingText: p.precedingText,
        chatHistory: compactChatHistory(base, p.precedingText),
        idempotencyKey: attempt.idempotencyKey,
        replacementConsent: p.replacementConsent,
        replacementSelection: p.replacementSelection,
      });
    } catch {
      result = null;
    } finally {
      lockRef.current.release();
      setIsGenerating(false);
    }

    if (result === null) {
      // Response lost / settlement error: the debit may or may not have happened — re-read, never resend.
      refreshWallet('settled');
      failedAttemptRef.current = attempt;
      failedKindRef.current = 'unknown';
      if (p.keySource === 'byok') {
        const outcome = resolveChatOutcome({ ok: false, status: 'failed', failureKind: 'unavailable' }, p.providerId);
        if (outcome.kind === 'notice') showNotice(outcome.notice);
      } else {
        showNotice(thrownChatNotice());
      }
      return;
    }

    const outcome = resolveChatOutcome(result, p.keySource === 'byok' ? p.providerId : undefined);
    if (outcome.kind === 'success') {
      failedAttemptRef.current = null;
      if (p.replacementSelection) {
        setProviderId(p.replacementSelection.providerId);
        setModel(p.replacementSelection.model);
        setKeySource('service');
      }
      setMessages([...base, {
        id: crypto.randomUUID(), role: 'assistant', text: result.reply ?? '',
        draft: result.draft ?? null, proposal: result.proposal ?? null, wasCapped: Boolean(result.wasCapped),
        cappedReason: result.wasCapped ? result.cappedReason : undefined,
        providerId: p.replacementSelection?.providerId ?? p.providerId,
        model: p.replacementSelection?.model ?? p.model,
        keySource: p.replacementSelection ? 'service' : p.keySource,
      }]);
      const capped = cappedPresentation(result);
      if (capped) toast(capped.toast);
      if (outcome.refreshBalance) router.refresh();
      if (shouldRefreshWalletAfterChat(outcome)) refreshWallet('settled');
      return;
    }

    const n = outcome.notice;
    if (n.removeUserTurn) setMessages([...p.history]);
    if (n.restoreInput) setChatInput(p.userMessage);
    failedAttemptRef.current = n.retryable || n.byokAction?.kind === 'replacement' ? attempt : null;
    failedKindRef.current = result.failureKind ?? 'unknown';
    if (n.byokAction?.kind === 'invalid_key') router.refresh();
    if (n.refreshBalance) router.refresh();
    if (shouldRefreshWalletAfterChat(outcome)) refreshWallet('settled');
    showNotice(n);
  }

  function handleSend() {
    const trimmed = chatInput.trim();
    if (!trimmed || isGenerating || lockRef.current.locked || consentPending || currentSelectionBlockReason) return;
    const failed = failedAttemptRef.current;
    // A new message after a failure drops the failed user turn from history.
    const history = failed ? messages.filter((m) => m.id !== failed.payload.userTurnId) : messages;
    failedAttemptRef.current = null;
    setChatInput('');
    void runAttempt(createSendAttempt(buildPayload(trimmed, history)));
  }

  /** 다시 시도: frozen snapshot + same key (UI-SPEC §1 row 2). Only when the selection changed AND the
   * failure never settled (rate_limited / credit_exhausted / unavailable / config) does the retry carry
   * the CURRENT selection under a NEW key; ambiguous kinds keep the old key (double-debit risk). */
  function handleRetry() {
    const attempt = failedAttemptRef.current;
    if (!attempt || isGenerating || lockRef.current.locked || consentPending) return;
    const current: Selection = { providerId, model, keySource };
    const changed = !isSameSelection(current, attemptSelection(attempt.payload));
    if (canRetryWithNewSelection(failedKindRef.current, changed)) {
      void runAttempt(createReselectedAttempt(attempt, current));
      return;
    }
    if (changed) toast(RETRY_KEEPS_FROZEN_MESSAGE);
    void runAttempt(attempt);
  }

  function handleDismiss() {
    setNotice(null);
    inputRef.current?.focus();
  }

  function handleUseServiceKey() {
    const action = notice?.notice.byokAction;
    const attempt = failedAttemptRef.current;
    if (!attempt || !action || action.kind !== 'replacement' || !action.selection || isGenerating || lockRef.current.locked) return;
    // Explicit consent goes through the same actual-selection guard; while the replacement
    // service is unusable neither the snapshot nor the visible model/cost owner changes.
    const blocked = selectionBlockReason(availabilityStatus, canUseSelection(action.selection));
    if (blocked) {
      setAttemptBlockedReason(blocked);
      return;
    }
    const next = createReplacementAttempt(attempt, action.selection);
    setProviderId(action.selection.providerId);
    setModel(action.selection.model);
    setKeySource('service');
    // 같은 동의를 두 번 묻지 않는다: 전송 뒤 새로고침으로 계정 기본값 카드가 다시 뜨는 것을 막는다.
    setFallbackResolved(true);
    void runAttempt(next);
  }

  function handleCancelReplacement() {
    setNotice(null);
    inputRef.current?.focus();
  }

  /** Drops the last AI turn (and the user message that prompted it, if any)
   * and resends the same request with a NEW key — a "redo" of the last exchange. */
  function handleRegenerate() {
    if (isGenerating || lockRef.current.locked || consentPending) return;
    const withoutLastAssistant = messages.slice(0, -1);
    const tail = withoutLastAssistant[withoutLastAssistant.length - 1];
    if (tail?.role === 'user') {
      void runAttempt(createSendAttempt(buildPayload(tail.text, withoutLastAssistant.slice(0, -1))));
    }
  }

  /** Discards the last AI turn (and the user message that prompted it, if
   * any) without resending — back to the chat state before that exchange. */
  function handleReject() {
    if (isGenerating || lockRef.current.locked) return;
    const withoutLastAssistant = messages.slice(0, -1);
    const tail = withoutLastAssistant[withoutLastAssistant.length - 1];
    setMessages(tail?.role === 'user' ? withoutLastAssistant.slice(0, -1) : withoutLastAssistant);
  }

  const modalMessage = messages.find((message) => message.id === modalMessageId);

  return (
    <aside className="flex h-[85vh] w-full flex-col overflow-hidden rounded-lg border border-border bg-background lg:sticky lg:top-8 lg:h-[calc(100vh-4rem)] lg:w-96 lg:shrink-0">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:gap-6 lg:p-6">
      <h2 className="text-xl font-semibold">AI 어시스턴트</h2>

      {defaultFallback && !fallbackResolved && (
        <DefaultFallbackNotice
          fallback={defaultFallback}
          onConsent={handleFallbackConsent}
          onPickOther={() => document.getElementById('ai-model-select')?.focus()}
          onDismiss={handleFallbackDismiss}
        />
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex w-full min-w-0 flex-col gap-1">
            <label htmlFor="ai-model-select" className="text-xs text-muted-foreground">AI 모델</label>
            <ModelPicker
              choices={modelChoices}
              value={encodeSelection({ providerId, model, keySource })}
              onSelection={(selection) => {
                setProviderId(selection.providerId); setModel(selection.model); setKeySource(selection.keySource); setFallbackResolved(true);
                setAttemptBlockedReason(null);
              }}
              loading={availabilityStatus === 'loading'}
              loadFailed={availabilityStatus === 'error'}
              onRetry={reloadAvailability}
            />
            <p className="text-xs text-muted-foreground">이 대화가 끝날 때까지 유지돼요</p>
            <div className="rounded-md border border-border p-2 text-xs text-muted-foreground">
              {'\uACC4\uC815 \uAE30\uBCF8\uAC12:'} {PROVIDER_LABELS[accountDefault.providerId]} {'\u00B7'} {PROVIDER_MODELS[accountDefault.providerId].find((entry) => entry.id === accountDefault.model)?.displayName ?? accountDefault.model} <Badge variant={accountDefault.keySource === 'byok' ? 'secondary' : 'outline'}>{KEY_SOURCE_LABEL[accountDefault.keySource]}</Badge>
              {' · '}<Link className="underline" href={DASHBOARD_ROUTES.writerAi.href}>설정에서 변경</Link>
            </div>
            {keySource !== 'byok' && (
              <p className="text-xs text-muted-foreground">입력 1,000 + 출력 1,000 토큰 기준 약 {exampleCost} 지갑 토큰 · 실제 비용은 사용량에 따라 달라져요</p>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label className="text-xs text-muted-foreground">장르</label>
            <Select value={genre} onValueChange={(value) => setGenre(value ?? GENRES[0])}>
              <SelectTrigger className="w-full"><SelectValue>{(value: string) => value}</SelectValue></SelectTrigger>
              <SelectContent>
                {GENRES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <AiInstructionControls
          presetLevel={presetLevel}
          onPresetChange={(level) => {
            setPresetLevel(level);
            // Beginner never edits the work instruction: an open modal closes (its pending
            // load/save is invalidated by the modal controller); the stored value is kept.
            if (level === 'beginner') setSystemInstructionOpen(false);
          }}
          customInstruction={customInstruction}
          onCustomInstructionChange={setCustomInstruction}
          onOpenSystemInstruction={() => { if (presetLevel !== 'beginner') setSystemInstructionOpen(true); }}
        />

        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">문체 프리셋</label>
          <Select value={styleId} onValueChange={(value) => setStyleId(value as StylePresetId)}>
            <SelectTrigger className="w-full">
              <SelectValue>
                {() => (
                  <span className="flex min-w-0 flex-1 items-baseline gap-2 text-left">
                    <span className="shrink-0">{STYLE_PRESETS[styleId].name}</span>
                    <span className="truncate text-xs text-muted-foreground">{STYLE_PRESETS[styleId].description}</span>
                  </span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STYLE_IDS.map((id) => (
                <SelectItem key={id} value={id}>
                  <span className="flex flex-col items-start">
                    <span>{STYLE_PRESETS[id].name}</span>
                    <span className="text-xs text-muted-foreground">{STYLE_PRESETS[id].description}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">첨부 파일 (이번 대화만)</span>
          <Button type="button" variant="outline" size="sm" onClick={() => setUploadOpen(true)}>
            <Paperclip className="size-3" /> 파일 업로드
          </Button>
        </div>
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {attachments.map((file) => (
              <Badge key={file.name} variant="secondary" className="gap-1">
                {file.name}
                <button type="button" aria-label={`${file.name} 첨부 해제`} onClick={() => setAttachments((prev) => prev.filter((f) => f.name !== file.name))}>
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">멘션된 문서</span>
        {mentionedNodes.length === 0 ? (
          <p className="text-xs text-muted-foreground">@를 입력해 설정집 문서를 멘션해 보세요.</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {mentionedNodes.map((node) => (
              <Badge key={node.id} variant="secondary" className="gap-1">
                {node.name}
                <button type="button" aria-label={`${node.name} 멘션 해제`} onClick={() => onRemoveMention(node.id)}>
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div ref={chatLogRef} className="flex min-h-48 flex-1 flex-col gap-3 overflow-y-auto">
        {messages.length === 0 ? (
          <p className="text-xs text-muted-foreground">AI에게 말을 걸어보세요 — 본문을 이어 써달라고 하거나, 인물/장소 같은 설정을 같이 정해달라고 요청할 수 있어요.</p>
        ) : (
          messages.map((message, index) => {
            if (message.role === 'user') {
              return (
                <div key={message.id} className="self-end max-w-[85%] rounded-lg bg-primary/10 px-3 py-2 text-sm whitespace-pre-wrap">
                  {message.text}
                </div>
              );
            }
            const isLast = index === messages.length - 1;
            return (
              <ChatMessageBubble
                key={message.id}
                text={message.text}
                draft={message.draft ?? null}
                proposal={message.proposal ?? null}
                savedNodeId={message.savedNodeId}
                wasCapped={Boolean(message.wasCapped)}
                cappedReason={message.cappedReason}
                interactive={isLast}
                isBusy={isGenerating}
                onInsertDraft={() => message.draft && onInsertText(message.draft)}
                onSaveProposal={() => setModalMessageId(message.id)}
                onRegenerate={handleRegenerate}
                onReject={handleReject}
              />
            );
          })
        )}
        {isGenerating && <p className="text-xs text-muted-foreground">AI가 응답을 생성하고 있어요...</p>}
      </div>

      <UploadFilesDialog
        workId={workId}
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        attachedCount={attachments.length}
        onAttach={(files) => setAttachments((prev) => [...prev, ...files.filter((f) => !prev.some((p) => p.name === f.name))])}
      />

      <SystemInstructionModal
        workId={workId}
        open={systemInstructionOpen}
        onOpenChange={setSystemInstructionOpen}
        disabled={presetLevel === 'beginner'}
      />

      {modalMessage?.proposal && (
        <SaveDocumentPlanModal
          workId={workId}
          open={Boolean(modalMessageId)}
          onOpenChange={(open) => { if (!open) setModalMessageId(null); }}
          proposal={modalMessage.proposal}
          generation={{ providerId: modalMessage.providerId ?? providerId, model: modalMessage.model ?? model, keySource: modalMessage.keySource ?? keySource, presetLevel, styleId, genre, customInstruction: customInstructionForPayload(presetLevel, customInstruction) }}
          onWalletRefresh={() => refreshWallet('regenerate')}
          onSaved={(nodeId) => {
            const proposal = modalMessage.proposal!;
            setMessages((prev) => prev.map((message) => message.id === modalMessage.id ? { ...message, savedNodeId: nodeId } : message));
            onAddMention({ id: nodeId, name: proposal.name, category: proposal.category });
            toast.success(`"${proposal.name}" 문서를 저장했어요.`);
            setModalMessageId(null);
          }}
        />
      )}

      </div>

      <div data-ai-panel-footer="" className="flex flex-col gap-4 border-t border-border p-4 lg:p-6 lg:pt-4">
      <div
        role={notice?.notice.variant === 'error' ? 'alert' : 'status'}
        aria-live={notice?.notice.variant === 'error' ? 'assertive' : 'polite'}
        className="empty:hidden"
      >
        {notice && (
          <AiPanelNotice
            key={notice.id}
            id={notice.id}
            notice={notice.notice}
            disabled={isGenerating}
            onDismiss={handleDismiss}
            onRetry={notice.notice.retryable ? handleRetry : undefined}
            retryButtonRef={retryButtonRef}
            settingsLinkRef={settingsLinkRef}
            cancelButtonRef={cancelButtonRef}
            onUseServiceKey={handleUseServiceKey}
            onCancelReplacement={handleCancelReplacement}
          />
        )}
      </div>

      <WalletBalanceGauge keySource={keySource} status={walletStatus} onRetry={() => refreshWallet('retry')} />

      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
          placeholder="AI에게 메시지 보내기"
          disabled={isGenerating || consentPending}
          className="flex-1"
        />
        <Button type="button" size="sm" disabled={isGenerating || !chatInput.trim() || consentPending || Boolean(currentSelectionBlockReason)} onClick={handleSend}>
          보내기
        </Button>
      </div>
      {selectionBlockedMessage && (
        <p data-selection-blocked="" role="status" aria-live="polite" className="text-xs text-muted-foreground">
          {selectionBlockedMessage}
          {availabilityStatus !== 'loading' && <>{' '}<button type="button" className="underline" onClick={reloadAvailability}>다시 확인</button></>}
        </p>
      )}
      </div>
    </aside>
  );
}
