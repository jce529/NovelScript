'use client';

import { useState, useTransition, useEffect, useReducer, useRef, use, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { AgeRatingField } from '@/components/works/age-rating-field';
import { setWorkAgeRatingAction } from '@/app/studio/[workId]/settings/age-rating-actions';
import type { AgeRating } from '@/lib/works/age-rating';
import { BUTTON_ROW } from '@/components/ui/button-row';
import { PRICE_TIERS } from '@/lib/chapters/price-tiers';
import { unpublishNotice } from '@/lib/chapters/unpublish-notice';
import {
  getChapterAction, saveChapterContentAction, publishChapterAction, unpublishChapterAction, countChapterHoldersAction,
} from './actions';
import { ReviewRequestPanel } from '@/components/moderation/review-request';
import { PendingTargetLine } from '@/components/proposals/pending-badges';
import { getPendingProposalsForTargetAction, type PendingForTarget } from '../../review/target-actions';
import { AiPanel, type MentionedNode } from './ai-panel/AiPanel';
import type { DefaultFallback, ProviderModelPair } from '@/lib/ai/providers/settings';
import type { ByokModelMap } from '@/lib/ai/providers/selection';
import { MentionAutocomplete, type MentionCandidate } from './ai-panel/MentionAutocomplete';
import { StudioEditorPanels } from '@/components/studio/studio-panel-shell';
import { StudioPane } from '@/components/studio/workspace/StudioPane';
import { useStudioWorkspace } from '@/components/studio/workspace/mobile-tabs';
import { SaveStatusChip } from '@/components/studio/save-status-chip';
import { createEditorState, editorReducer, selectSaveStatus } from '@/lib/studio/editor-state';
import { applyEdit, performSave, spliceAtSelection, type SaveBase } from '@/lib/studio/editor-session';
import { CONFLICT_COPY, SaveConflictDialog, copyDraftToClipboard, useSaveConflict } from '@/components/studio/save-conflict-dialog';
import { LinkResultToast } from '@/components/account/LinkResultToast';
import { PaidLockNotice, PAID_LOCK_NOTICE_ID } from '@/components/account/PaidLockNotice';
import { derivePublishToolbar, PAID_LOCK_COPY } from '@/lib/studio/derive-publish-toolbar';
import { identityVerificationHref } from '@/lib/auth/identity-link';

/** Load result for one resourceKey; a different key means "not loaded yet" (no reset effect needed). */
type LoadState =
  | {
      key: string;
      status: 'ok';
      title: string;
      genre: string | null;
      defaultProviderModel: ProviderModelPair | null;
      defaultFallback: DefaultFallback | null;
      byokModels: ByokModelMap;
    }
  | { key: string; status: 'error' };

export default function ChapterEditorPage({
  params,
}: {
  params: Promise<{ workId: string; chapterId: string }>;
}) {
  const { workId, chapterId } = use(params);
  const resourceKey = `chapter:${workId}:${chapterId}`;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { notifyInsert } = useStudioWorkspace();
  const [editor, dispatch] = useReducer(editorReducer, undefined, createEditorState);
  const [isPublished, setIsPublished] = useState(false);
  const [priceTier, setPriceTier] = useState<number | null>(null);
  const [isPaid, setIsPaid] = useState(false);
  // Phase 25 (D-13): server verification state from getChapterAction; null until loaded.
  const [isVerified, setIsVerified] = useState<boolean | null>(null);
  const [savedPriceTier, setSavedPriceTier] = useState<number | null>(null);
  const router = useRouter();
  const [loadState, setLoadState] = useState<LoadState | null>(null);
  const [pendingProposals, setPendingProposals] = useState<({ key: string } & PendingForTarget) | null>(null);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  // A-17: a work made before age ratings existed picks one right before its next publish.
  const [askAgeRating, setAskAgeRating] = useState(false);
  const [ageRating, setAgeRating] = useState<AgeRating | null>(null);
  // 06 BUG-02: readers who own this chapter; null = not known yet or the lookup failed.
  const [holderCount, setHolderCount] = useState<number | null>(null);
  // Publish/unpublish pending only; save pending lives in the editor reducer (separate states).
  const [isPublishPending, startPublishTransition] = useTransition();
  const [mentionedNodes, setMentionedNodes] = useState<MentionedNode[]>([]);
  const editorRef = useRef(editor);
  const activeKeyRef = useRef(resourceKey);
  const requestCounter = useRef(0);
  const saveConflict = useSaveConflict(resourceKey);

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    activeKeyRef.current = resourceKey;
    // A late answer for another chapter must never reach the new draft.
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets mentions when the chapter changes, before the async fetch below
    setMentionedNodes([]);
    getChapterAction(chapterId).then((chapter) => {
      if (cancelled) return;
      if (!chapter) {
        setLoadState({ key: resourceKey, status: 'error' });
        return;
      }
      dispatch({ type: 'load', resourceKey, content: chapter.content ?? '' });
      setIsPublished(chapter.is_published);
      setPriceTier(chapter.price_tier);
      setSavedPriceTier(chapter.price_tier);
      setIsPaid(chapter.price_tier !== null);
      setIsVerified(chapter.isVerified);
      setConfirmUnpublish(false);
      setAskAgeRating(false);
      setLoadState({
        key: resourceKey,
        status: 'ok',
        title: chapter.title,
        genre: chapter.genre ?? null,
        defaultProviderModel: chapter.defaultProviderModel,
        defaultFallback: chapter.defaultFallback ?? null,
        byokModels: chapter.byokModels,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [workId, chapterId, resourceKey]);

  // Pending MCP proposals for this chapter (14-07). Separate from the editor load so a
  // failed/slow count never blocks writing; keyed so a late answer for another chapter is ignored.
  useEffect(() => {
    let cancelled = false;
    getPendingProposalsForTargetAction(workId, 'chapter', chapterId)
      .then((result) => { if (!cancelled) setPendingProposals({ key: resourceKey, ...result }); })
      .catch(() => { if (!cancelled) setPendingProposals(null); });
    return () => { cancelled = true; };
  }, [workId, chapterId, resourceKey]);

  const pendingHere = pendingProposals?.key === resourceKey ? pendingProposals : null;
  const current = loadState?.key === resourceKey ? loadState : null;
  const loaded = current?.status === 'ok';
  const synced = editor.resourceKey === resourceKey;
  const saving = selectSaveStatus(editor) === 'saving';

  function onEdit(content: string) {
    applyEdit(!loaded, resourceKey, content, dispatch);
  }

  /** BUG-06: `base` is only passed by "내 내용으로 덮어쓰기"; normal saves use the loaded/saved body. */
  const save = (base?: SaveBase) => {
    requestCounter.current += 1;
    void performSave({
      state: editorRef.current,
      readOnly: !loaded,
      requestId: `${resourceKey}#${requestCounter.current}`,
      dispatch,
      base,
      save: (content, saveBase) => saveChapterContentAction(workId, chapterId, content, saveBase),
      onSuccess: () => toast.success('저장했어요.'),
      onFailure: (message) => toast.error(message),
      onConflict: (currentHash) => saveConflict.report(currentHash),
    });
  };

  async function reloadLatest() {
    const key = resourceKey;
    if (!(await copyDraftToClipboard(editorRef.current.currentContent))) {
      toast.error(CONFLICT_COPY.copyFailed);
      return;
    }
    const latest = await getChapterAction(chapterId);
    if (activeKeyRef.current !== key) return;
    if (!(latest)) {
      toast.error(CONFLICT_COPY.reloadFailed);
      return;
    }
    saveConflict.clear();
    dispatch({ type: 'load', resourceKey: key, content: latest.content ?? '' });
    toast.success(CONFLICT_COPY.reloaded);
  }

  function overwriteWithDraft() {
    const currentHash = saveConflict.currentHash;
    saveConflict.clear();
    save(currentHash ? { hash: currentHash } : undefined);
  }

  const publish = (rating: AgeRating | null = null) => {
    const key = resourceKey;
    startPublishTransition(async () => {
      if (rating) {
        const saved = await setWorkAgeRatingAction(workId, rating);
        if (activeKeyRef.current !== key) return;
        if (!saved.ok) {
          toast.error(saved.error);
          return;
        }
        setAskAgeRating(false);
      }
      const result = await publishChapterAction(workId, chapterId, isPaid ? (priceTier ?? PRICE_TIERS[0]) : null);
      if (activeKeyRef.current !== key) return;
      if (result.ok) {
        setIsPublished(true);
        setSavedPriceTier(isPaid ? (priceTier ?? PRICE_TIERS[0]) : null);
        toast.success('발행했어요.');
      } else if (result.ageRatingRequired) {
        setAskAgeRating(true);
      } else if (result.verificationRequired) {
        // D-14: the server (or the 0051 trigger) refused a paid publish; offer the same path.
        setIsVerified(false);
        toast.error(result.error, { action: { label: PAID_LOCK_COPY.link, onClick: () => goVerify() } });
      } else toast.error(result.error ?? '저장하지 못했어요. 잠시 후 다시 시도해주세요.');
    });
  };

  const chapterPath = `/studio/${workId}/chapters/${chapterId}`;
  const verifyHref = identityVerificationHref(chapterPath);
  const hasUnsavedChanges = selectSaveStatus(editor) !== 'saved';
  const publishToolbar = derivePublishToolbar({ isVerified, savedPriceTier, isPaid });

  function goVerify() {
    if (selectSaveStatus(editorRef.current) !== 'saved') {
      toast(PAID_LOCK_COPY.unsaved);
      return;
    }
    router.push(verifyHref);
  }

  const openUnpublishDialog = () => {
    const key = resourceKey;
    setHolderCount(null);
    setConfirmUnpublish(true);
    void countChapterHoldersAction(chapterId)
      .then((count) => { if (activeKeyRef.current === key) setHolderCount(count); })
      .catch(() => { /* stays unknown: the dialog keeps the general wording */ });
  };

  const unpublish = () => {
    const key = resourceKey;
    startPublishTransition(async () => {
      const result = await unpublishChapterAction(workId, chapterId);
      if (activeKeyRef.current !== key) return;
      setConfirmUnpublish(false);
      if (result.ok) { setIsPublished(false); toast.success('발행을 취소했어요.'); }
      else toast.error(result.error ?? '저장하지 못했어요. 잠시 후 다시 시도해주세요.');
    });
  };

  function addMention(candidate: MentionCandidate) {
    setMentionedNodes((prev) => (prev.some((n) => n.id === candidate.id) ? prev : [...prev, candidate]));
  }

  function removeMention(id: string) {
    setMentionedNodes((prev) => prev.filter((n) => n.id !== id));
  }

  /** D-10/EDIT-04: insert generated text at the CURRENT cursor position (read at
   * insert-click time, not at generation-click time — the writer may move the
   * cursor while a preview is showing). Goes through the edit event so it marks the draft dirty. */
  function insertTextAtCursor(text: string) {
    if (!loaded) return;
    const textarea = textareaRef.current;
    const latest = editorRef.current.currentContent;
    const start = textarea ? textarea.selectionStart : null;
    const end = textarea ? textarea.selectionEnd : null;
    onEdit(spliceAtSelection(latest, text, start, end));
    notifyInsert();
    if (textarea && start !== null) {
      requestAnimationFrame(() => {
        textarea.focus();
        const cursor = start + text.length;
        textarea.selectionStart = cursor;
        textarea.selectionEnd = cursor;
      });
    }
  }

  if (current?.status === 'error') {
    return (
      <p role="alert" className="text-sm text-destructive">
        회차를 불러오지 못했어요.
      </p>
    );
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
      {current?.status === 'ok' && <span className="truncate text-sm font-medium">{current.title}</span>}
      <SaveStatusChip state={editor} />
      <Button variant="outline" size="sm" disabled={saving || !loaded} onClick={() => save()}>회차 저장</Button>

      <div className="ml-4 flex items-center gap-2">
        <Button
          type="button"
          variant={!isPaid ? 'default' : 'outline'}
          size="sm"
          onClick={() => setIsPaid(false)}
        >
          무료
        </Button>
        <Button
          type="button"
          variant={isPaid ? 'default' : 'outline'}
          size="sm"
          disabled={publishToolbar.paidDisabled}
          aria-disabled={publishToolbar.paidDisabled || undefined}
          aria-describedby={publishToolbar.notice ? PAID_LOCK_NOTICE_ID : undefined}
          className={publishToolbar.paidDisabled && !isPaid ? 'text-muted-foreground' : undefined}
          onClick={() => setIsPaid(true)}
        >
          {publishToolbar.paidDisabled && <Lock aria-hidden />}
          유료
        </Button>
        {publishToolbar.showPriceSelect && (
          <Select
            value={String(priceTier ?? PRICE_TIERS[0])}
            onValueChange={(value) => setPriceTier(Number(value))}
            disabled={publishToolbar.priceSelectDisabled}
          >
            <SelectTrigger aria-label="가격 선택" className="w-32">
              <SelectValue>{(value: string) => `${value} 토큰`}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {PRICE_TIERS.map((tier) => (
                <SelectItem key={tier} value={String(tier)}>{tier} 토큰</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {publishToolbar.notice && <PaidLockNotice href={verifyHref} hasUnsavedChanges={hasUnsavedChanges} />}
      {loaded && isVerified !== null && (
        <Suspense fallback={null}>
          <LinkResultToast verified={isVerified} />
        </Suspense>
      )}

      {!isPublished ? (
        <Button size="sm" disabled={isPublishPending || !loaded || publishToolbar.publishDisabled} onClick={() => publish()} className="ml-auto">발행하기</Button>
      ) : (
        <Button size="sm" variant="outline" disabled={isPublishPending} onClick={openUnpublishDialog} className="ml-auto">
          발행 취소
        </Button>
      )}

      <Dialog open={confirmUnpublish} onOpenChange={setConfirmUnpublish}>
        <DialogContent>
          <DialogHeader><DialogTitle>발행을 취소할까요?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {unpublishNotice(holderCount)}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmUnpublish(false)}>취소</Button>
            <Button variant="outline" disabled={isPublishPending} onClick={unpublish}>발행 취소</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={askAgeRating} onOpenChange={(open) => { if (!isPublishPending) setAskAgeRating(open); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>발행하기 전에 연령 등급을 골라 주세요</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">작품마다 한 번만 고르면 되고, 작품 설정에서 바꿀 수 있어요.</p>
          <AgeRatingField value={ageRating} onChange={setAgeRating} disabled={isPublishPending} hideLegend />
          <div className={`${BUTTON_ROW} ml-auto`}>
            <Button variant="outline" disabled={isPublishPending} onClick={() => setAskAgeRating(false)}>취소</Button>
            <Button disabled={isPublishPending || !ageRating} onClick={() => publish(ageRating)}>등급 저장하고 발행</Button>
          </div>
        </DialogContent>
      </Dialog>
      <SaveConflictDialog
        open={saveConflict.open}
        subject="회차"
        onOpenChange={(open) => { if (!open) saveConflict.clear(); }}
        onReload={() => void reloadLatest()}
        onOverwrite={overwriteWithDraft}
      />
    </div>
  );

  return (
    <StudioEditorPanels
      resourceKey={resourceKey}
      toolbar={
        <StudioPane pane="write" domId={false}>
          {toolbar}
        </StudioPane>
      }
      editor={
        <StudioPane pane="write" className="flex min-w-0 flex-1 flex-col gap-4">
          {pendingHere && (
            <PendingTargetLine workId={workId} subject="회차" count={pendingHere.count} proposalIds={pendingHere.proposalIds} />
          )}
          <ReviewRequestPanel workId={workId} chapterId={chapterId} />
          <Textarea
            ref={textareaRef}
            value={synced ? editor.currentContent : ''}
            onChange={(e) => onEdit(e.target.value)}
            disabled={!loaded || !synced}
            className="min-h-[50vh] text-sm leading-[1.7]"
          />
          <MentionAutocomplete
            workId={workId}
            textareaRef={textareaRef}
            content={editor.currentContent}
            onContentChange={onEdit}
            onMention={addMention}
          />
        </StudioPane>
      }
      ai={
        current?.status === 'ok' && current.defaultProviderModel ? (
          <StudioPane pane="ai">
          <AiPanel
            key={chapterId}
            defaultProviderId={current.defaultProviderModel.providerId}
            defaultModel={current.defaultProviderModel.model}
            defaultKeySource={current.defaultProviderModel.keySource}
            defaultFallback={current.defaultFallback}
            byokModels={current.byokModels}
            workId={workId}
            chapterId={chapterId}
            content={editor.currentContent}
            defaultGenre={current.genre}
            mentionedNodes={mentionedNodes}
            onRemoveMention={removeMention}
            onAddMention={addMention}
            onInsertText={insertTextAtCursor}
          />
          </StudioPane>
        ) : undefined
      }
    />
  );
}
