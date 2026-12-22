import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { validateTargetFolder, validateTargetTemplate, formatFolderPath, TEMPLATE_REVALIDATION_FAILED } from '@/lib/kb/actions';
import { finalizeServiceOutputCap, preflightPaidGeneration, settlePaidGeneration, type PaidGenerationIdentity } from '@/lib/ai/paid-generation';
import { composeSystemInstruction, type DocumentProposal, type PresetLevel, type StylePresetId } from '@/lib/ai/prompt';
import { validateDocumentAgainstPlan } from '@/lib/ai/document-contract';
import { CHAT_COPY, classifyCappedReason, type ChatResult } from '@/lib/ai/chat-result';
import { parseChatResponse } from '@/lib/ai/chat-parse';
import { GenerationRejectedError } from '@/lib/ai/generation-rejected';
import { KB_CATEGORIES } from '@/lib/kb/categories';
import type { ModelTier, ProviderClient, ProviderId } from '@/lib/ai/providers/types';
import { MODEL_TIER_TO_ID } from '@/lib/ai/providers/models';
import { CUSTOM_INSTRUCTION_MAX_LENGTH } from '@/lib/ai/regenerate-contract';
import type { GenerationRoute } from '@/lib/ai/providers/byok';
import type { Selection } from '@/lib/ai/providers/selection';

export const REGENERATION_FAILED = '문서를 다시 생성하지 못했어요. 다시 시도해주세요.';
/** BUG-07: 응답이 출력 길이 한도에 닿아 잘린 경우. 구조 오류와 구분해 안내하며 차감하지 않는다. */
export const REGENERATION_TRUNCATED = '문서가 길어서 생성 도중 잘렸어요. 사용한 토큰은 차감되지 않았어요. 다시 시도해주세요.';
/** BUG-11: 잔액이 출력 한도를 줄여 잘린 경우. 충전 전에는 다시 시도해도 같은 결과라 원인을 따로 알린다. */
export const REGENERATION_TRUNCATED_BY_BALANCE = '남은 토큰이 적어서 생성 도중 멈췄어요. 사용한 토큰은 차감되지 않았어요. 토큰을 충전한 뒤 다시 시도해주세요.';

export type RegenerateResult =
  | { ok: true; content: string; name: string; remainingBalance?: number }
  | { kind: 'replacement_required'; ok: false; error: string; status: 'failed'; failureKind: 'unavailable'; replacement: Selection | null; original: Pick<Selection, 'providerId' | 'model'> }
  | { ok: false; error: string; status?: ChatResult['status']; failureKind?: ChatResult['failureKind']; failureOrigin?: ChatResult['failureOrigin'] };

const UUID = z.string().uuid();
const LINKABLE_NAME_LIMIT = 200;

/** BUG-05: 호출자 본인의 이 작품(5개 카테고리+custom)과 계정 공유 KB의 파일 이름(mentions와 같은 범위). `names`를 주면 그 이름만 조회한다. 조회 오류는 null(fail closed). */
async function queryKbFileNames(
  supabase: SupabaseClient, { ownerId, workId, names }: { ownerId: string; workId: string; names?: string[] },
): Promise<string[] | null> {
  try {
    let work = supabase.from('kb_nodes').select('name').eq('owner_id', ownerId).eq('work_id', workId).eq('scope', 'work')
      .eq('node_type', 'file').in('category', [...KB_CATEGORIES, 'custom']).is('deleted_at', null);
    let shared = supabase.from('kb_nodes').select('name').eq('owner_id', ownerId).eq('scope', 'account_template')
      .eq('node_type', 'file').is('deleted_at', null);
    if (names) { work = work.in('name', names); shared = shared.in('name', names); }
    else { work = work.order('name').limit(LINKABLE_NAME_LIMIT); shared = shared.order('name').limit(LINKABLE_NAME_LIMIT); }
    const [w, a] = await Promise.all([work, shared]);
    if (w.error || a.error) return null;
    return [...new Set([...(w.data ?? []), ...(a.data ?? [])].map((row) => String(row.name).trim()))];
  } catch {
    return null;
  }
}

async function findExistingLinkTargets(
  supabase: SupabaseClient, input: { ownerId: string; workId: string; names: string[] },
): Promise<Set<string> | null> {
  const found = await queryKbFileNames(supabase, input);
  return found ? new Set(found) : null;
}

/** BUG-05: 모델에게 링크해도 되는 KB 문서 이름을 알려 주는 프롬프트 문단. 목록을 못 얻으면 새 링크를 금지한다. */
async function linkPolicyPrompt(supabase: SupabaseClient, input: { ownerId: string; workId: string; selfName: string }): Promise<string> {
  const names = await queryKbFileNames(supabase, input);
  const linkable = (names ?? []).filter((name) => name !== input.selfName.trim());
  if (linkable.length === 0) return '\n링크: 기존 생성 결과에 없는 [[링크]]를 새로 만들지 말 것. 다른 문서 이름은 링크 없이 일반 텍스트로 쓸 것.';
  return `\n링크: [[문서 이름]] 형태의 링크는 아래 KB 문서 이름만 사용할 것(기존 생성 결과에 이미 있는 링크는 유지). 아래에 없는 인물·세력·장소 이름은 [[ ]] 없이 일반 텍스트로 쓸 것.\nKB 문서: ${linkable.join(', ')}`;
}

type RegenerationCheck = { reason: string; content: null } | { reason: null; content: string };

/** 재생성 응답 검증(구조·본문 제목·자기 링크 보존·새 링크 KB 존재). 통과하면 본문을, 거부하면 사유 코드를 돌려준다. */
async function validateRegeneratedDocument(
  supabase: SupabaseClient,
  input: { text: string; ownerId: string; workId: string; proposal: DocumentProposal; templateContent: string },
): Promise<RegenerationCheck> {
  const reject = (reason: string): RegenerationCheck => ({ reason, content: null });
  const parsed = parseChatResponse(input.text);
  if (!validateDocumentAgainstPlan(parsed.proposal, {
    category: input.proposal.category, templateContent: input.templateContent,
  }).ok) return reject('structure');
  const content = parsed.proposal!.content;
  // BUG-04: 템플릿만 바꾸는 재생성이므로 본문 제목이 원본 이름과 다르면 거부한다(이름 자체는 호출자가 원본으로 강제).
  const title = content.split('\n').map((line) => line.trim()).find((line) => /^#\s+\S/.test(line));
  if (title && !title.includes(input.proposal.name.trim())) return reject('title');
  const links = (text: string) => [...text.matchAll(/\[\[([^\[\]]+)\]\]/g)].map((match) => match[1]);
  const originalLinks = links(input.proposal.content);
  const regeneratedLinks = links(content);
  if (
    regeneratedLinks.filter((target) => target === input.proposal.name).length <
      originalLinks.filter((target) => target === input.proposal.name).length
  ) return reject('self_link');
  // BUG-05: 원본에 없던 링크는 KB에 실제 있는 문서일 때만 허용한다(지어낸 링크 차단).
  const newTargets = [...new Set(regeneratedLinks.filter((target) => !originalLinks.includes(target)).map((target) => target.trim()))];
  if (newTargets.length > 0) {
    const existing = await findExistingLinkTargets(supabase, { ownerId: input.ownerId, workId: input.workId, names: newTargets });
    if (!existing) return reject('link_lookup');
    if (newTargets.some((target) => !existing.has(target))) return reject('unknown_link');
  }
  return { reason: null, content };
}

export async function regenerateDocumentWithTemplate(
  supabase: SupabaseClient,
  client: ProviderClient,
  input: {
    ownerId: string; workId: string; proposal: DocumentProposal; templateId: string | null;
    targetFolderId: string; folderVersion?: string; idempotencyKey: string;
    presetLevel: PresetLevel; styleId: StylePresetId; genre: string;
    route?: GenerationRoute;
    /** 04-09: validated freeform instruction and the server-read work instruction (never client input). */
    customInstruction?: string | null;
    workSystemInstruction?: string | null;
  } & ({ providerId: ProviderId; model: string; keySource?: 'service' | 'byok'; modelTier?: never } | { modelTier: ModelTier; providerId?: never; model?: never; keySource?: 'service' }),
): Promise<RegenerateResult> {
  const providerId = input.providerId ?? 'gemini';
  const model = input.model ?? MODEL_TIER_TO_ID[input.modelTier!];
  const modelIdentity = { providerId, model };
  if (
    !UUID.safeParse(input.idempotencyKey).success || !UUID.safeParse(input.workId).success ||
    !UUID.safeParse(input.targetFolderId).success ||
    (input.templateId !== null && !UUID.safeParse(input.templateId).success) ||
    (input.modelTier !== undefined && !['lite', 'pro'].includes(input.modelTier)) ||
    !input.proposal.name.trim() || input.proposal.name.length > 100 || input.proposal.content.length > 20000 ||
    input.genre.length > 100 ||
    (input.customInstruction != null && (typeof input.customInstruction !== 'string' || input.customInstruction.length > CUSTOM_INSTRUCTION_MAX_LENGTH)) ||
    (input.workSystemInstruction != null && (typeof input.workSystemInstruction !== 'string' || input.workSystemInstruction.length > CUSTOM_INSTRUCTION_MAX_LENGTH))
  ) return { ok: false, error: CHAT_COPY.invalid_input, failureKind: 'invalid_input' };

  const targetTemplate = await validateTargetTemplate(supabase, {
    ownerId: input.ownerId, workId: input.workId, category: input.proposal.category, templateId: input.templateId,
  });
  if (!targetTemplate.ok) return { ok: false, error: TEMPLATE_REVALIDATION_FAILED };
  const targetFolder = await validateTargetFolder(supabase, {
    ownerId: input.ownerId, workId: input.workId, category: input.proposal.category,
    targetFolderId: input.targetFolderId, expectedVersion: input.folderVersion,
  });
  if (!targetFolder.ok) return { ok: false, error: targetFolder.error };

  const identity = { ownerId: input.ownerId, idempotencyKey: input.idempotencyKey, ...modelIdentity } as PaidGenerationIdentity;
  const preflight = input.route
    ? await preflightPaidGeneration(supabase, { ...identity, workId: input.workId, chapterId: null }, input.route)
    : await preflightPaidGeneration(supabase, { ...identity, workId: input.workId, chapterId: null });
  if (!preflight.ok) {
    if (preflight.replacement !== undefined) return {
      kind: 'replacement_required', ok: false, status: 'failed', failureKind: 'unavailable',
      replacement: preflight.replacement, original: { providerId, model },
      error: preflight.chatResult.error ?? CHAT_COPY.byokPending,
    };
    return {
      ok: false,
      error: preflight.chatResult.error ?? CHAT_COPY.unknown,
      status: preflight.chatResult.status,
      failureKind: preflight.chatResult.failureKind,
    };
  }
  const activeClient = input.route && input.route.kind !== 'replacement_required' ? input.route.client : client;

  // BUG-06: settle releases the wallet lease; this also covers exits before settle.
  try {
    const systemInstruction = composeSystemInstruction({
      presetLevel: input.presetLevel,
      styleId: input.styleId,
      genre: input.genre,
      customInstruction: input.customInstruction,
      workSystemInstruction: input.workSystemInstruction,
      documentPlan: {
        category: input.proposal.category,
        folderPath: formatFolderPath(input.proposal.category, targetFolder.folder.path, '/'),
        templateName: targetTemplate.template.name,
        templateContent: targetTemplate.template.content,
        purpose: `${input.proposal.category} 설정`,
      },
    });
    const linkPolicy = await linkPolicyPrompt(supabase, { ownerId: input.ownerId, workId: input.workId, selfName: input.proposal.name });
    const contents = `문서 이름은 반드시 "${input.proposal.name}" 그대로 유지하고 본문 제목에도 같은 이름을 쓸 것.\n질문이나 확인 요청 없이 [DOCUMENT] 블록만 출력할 것([REPLY]로 되묻지 말 것). 기존 결과에 없는 칸은 "미정"으로 채울 것.\n기존 생성 결과(사실 원천 — 새 템플릿 구조로 다시 정리하고, 여기에 없는 사실을 새로 확정하지 말 것):\n${input.proposal.content}${linkPolicy}`;
    const capped = await finalizeServiceOutputCap(preflight.ctx, { systemInstruction, contents });
    if (!capped.ok) {
      return {
        ok: false,
        error: capped.chatResult.error ?? CHAT_COPY.insufficientBalanceForInput,
        status: capped.chatResult.status,
        failureKind: capped.chatResult.failureKind,
      };
    }
    const activeCtx = capped.ctx;
    // BUG-06: 검증은 차감 전에(콜백 안에서) 한다. 거부되면 과금하지 않고 같은 키로 재시도할 수 있다.
    let validatedContent: string | null = null;
    const generationModel = 'walletBalance' in activeCtx ? activeCtx.model : activeCtx.route.trusted.selection.model;
    const settled = await settlePaidGeneration(activeClient, activeCtx, {
      ...identity, workId: input.workId, chapterId: null, ledgerReason: `document_regenerate:${input.workId}`,
    }, async () => {
      const generated = await activeClient.generateContent({
        model: generationModel, systemInstruction, contents,
        maxOutputTokens: activeCtx.maxOutputTokens, temperature: 0.7,
      });
      // BUG-07 관측: 잘림(max_tokens)·사고 토큰 비중을 확인하기 위한 로그. 본문은 남기지 않는다.
      console.info('[ai] regenerate observed', {
        provider: client.provider, finishReason: generated.finishReason, maxOutputTokens: activeCtx.maxOutputTokens,
        outputTokens: generated.usage.outputTokens, thoughtsTokens: generated.usage.thoughtsTokens,
        textLength: generated.text.length, idempotencyKey: input.idempotencyKey,
      });
      if (generated.refusal) return generated; // 안전 거부는 기존대로 사용량만큼 과금된다(D-05..D-08)
      // BUG-07: 잘린 응답은 구조 검증 전에 별도 사유로 거부한다(무과금, 같은 키로 재시도 가능).
      if (generated.finishReason === 'max_tokens') {
        const byBalance = classifyCappedReason({ maxOutputTokens: activeCtx.maxOutputTokens, usage: generated.usage }) === 'balance';
        throw new GenerationRejectedError(byBalance ? REGENERATION_TRUNCATED_BY_BALANCE : REGENERATION_TRUNCATED, 'truncated');
      }
      const rejection = await validateRegeneratedDocument(supabase, {
        text: generated.text, ownerId: input.ownerId, workId: input.workId, proposal: input.proposal,
        templateContent: targetTemplate.template.content,
      });
      if (rejection.reason) throw new GenerationRejectedError(REGENERATION_FAILED, rejection.reason);
      validatedContent = rejection.content;
      return generated;
    });
    if (settled.kind === 'terminal') {
      return {
        ok: false,
        error: settled.chatResult.error ?? (settled.chatResult.status === 'refused' ? CHAT_COPY.refusedTitle : CHAT_COPY.unknown),
        status: settled.chatResult.status,
        failureKind: settled.chatResult.failureKind,
        ...(settled.chatResult.failureOrigin ? { failureOrigin: settled.chatResult.failureOrigin } : {}),
      };
    }
    if (validatedContent === null) return { ok: false, error: REGENERATION_FAILED };
    return {
      ok: true,
      content: validatedContent,
      name: input.proposal.name,
      ...('remainingBalance' in settled ? { remainingBalance: settled.remainingBalance } : {}),
    };
  } finally {
    if ('release' in preflight.ctx) await preflight.ctx.release?.();
  }
}
