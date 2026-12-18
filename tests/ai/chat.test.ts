import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chat, parseChatResponse } from '../../lib/ai/chat';
import { createMockProvider, okResult } from '../helpers/mock-provider';
import { CHAT_COPY } from '../../lib/ai/chat-result';
import { computeMaxOutputTokensWithInput, estimateInputTokens } from '../../lib/ai/cost';
import { GEMINI_PRICING_USD_PER_MILLION } from '../../lib/ai/providers/gemini/cost';
import { createChapter } from '../../lib/chapters/actions';
import { adminClient, createTestUser, deleteTestUser } from '../helpers/db';

describe('lib/ai/chat.ts — parseChatResponse (REPLY/DRAFT/DOCUMENT protocol)', () => {
  it('parses a plain [REPLY]-only response (no draft, no proposal)', () => {
    const result = parseChatResponse('[REPLY]\n어떤 전개를 원하세요?\n[/REPLY]');
    expect(result).toEqual({ reply: '어떤 전개를 원하세요?', draft: null, proposal: null });
  });

  it('parses a [REPLY] + [DRAFT] response as a chapter-prose draft', () => {
    const raw = '[REPLY]\n이렇게 이어봤어요.\n[DRAFT]\n태준이 손을 내밀었다.\n[/DRAFT]';
    const result = parseChatResponse(raw);
    expect(result.reply).toBe('이렇게 이어봤어요.');
    expect(result.draft).toBe('태준이 손을 내밀었다.');
    expect(result.proposal).toBeNull();
  });

  it('parses a [REPLY] + [DOCUMENT] response as a KB document proposal', () => {
    const raw = '[REPLY]\n확인했어요.\n[DOCUMENT]\n카테고리: 장소\n이름: 폐허가 된 성당\n내용:\n전쟁으로 무너진 성당.\n[/DOCUMENT]';
    const result = parseChatResponse(raw);
    expect(result.reply).toBe('확인했어요.');
    expect(result.draft).toBeNull();
    expect(result.proposal).toEqual({ category: '장소', name: '폐허가 된 성당', content: '전쟁으로 무너진 성당.' });
  });

  it('falls back to the whole text as the reply when the model ignores the format', () => {
    const result = parseChatResponse('그냥 평범한 대답입니다.');
    expect(result).toEqual({ reply: '그냥 평범한 대답입니다.', draft: null, proposal: null });
  });

  it('never returns a proposal for an invalid/unrecognized category (no garbage KB doc)', () => {
    const raw = '[REPLY]\n정리했어요.\n[DOCUMENT]\n카테고리: 소품\n이름: 뭔가\n내용:\n내용\n[/DOCUMENT]';
    expect(parseChatResponse(raw).proposal).toBeNull();
  });

  it('never returns a proposal when the document block is missing a required field', () => {
    const raw = '[REPLY]\n정리했어요.\n[DOCUMENT]\n카테고리: 인물\n내용:\n이름 없이 내용만\n[/DOCUMENT]';
    expect(parseChatResponse(raw).proposal).toBeNull();
  });
});

describe('lib/ai/chat.ts — chat() (this session: unified chat, D-13 wallet lifecycle reused)', () => {
  const admin = adminClient();
  let owner: { id: string };
  let workId: string;
  let chapterId: string;

  beforeAll(async () => {
    owner = await createTestUser();
    const { data: work } = await admin.rpc('create_work', {
      p_owner_id: owner.id, p_title: '테스트 작품 (chat)', p_synopsis: null, p_cover_image_url: null, p_genre: null,
    });
    workId = work as string;
    const chapter = await createChapter(admin, { ownerId: owner.id, workId, title: '1화' });
    chapterId = chapter.chapterId!;
  }, 30000);

  afterAll(async () => {
    await deleteTestUser(owner.id);
  });

  it('debits the wallet with ACTUAL usage and returns the parsed reply/draft (Pitfall 2)', async () => {
    await admin.rpc('apply_wallet_delta', { p_wallet_id: owner.id, p_delta: 1000, p_reference_type: 'test_grant', p_reference_id: 'grant-1', p_reason: 'test' });
    const { data: before } = await admin.from('wallets').select('balance').eq('id', owner.id).single();

    const client = createMockProvider({
      generateContent: async () => ({
        text: '[REPLY]\n이렇게 이어봤어요.\n[DRAFT]\n생성된 문단\n[/DRAFT]',
        finishReason: 'stop', refusal: null, usage: { inputTokens: 100, outputTokens: 200, thoughtsTokens: null, reported: { input: true, output: true } },
      }),
    });

    const result = await chat(admin, client, {
      ownerId: owner.id, workId, chapterId, providerId: 'gemini', model: 'gemini-3.5-flash',
      mentionedNodeIds: [], presetLevel: 'intermediate', styleId: 'concise-hemingway', genre: '판타지',
      precedingText: '어느 날...', chatHistory: [{ role: 'user', content: '이어서 써줘' }],
      idempotencyKey: crypto.randomUUID(),
    });

    expect(result.ok).toBe(true);
    expect(result.reply).toBe('이렇게 이어봤어요.');
    expect(result.draft).toBe('생성된 문단');
    expect(result.proposal).toBeNull();

    const { data: after } = await admin.from('wallets').select('balance').eq('id', owner.id).single();
    // computeDebitAmount({modelTier:'lite', promptTokenCount:100, candidatesTokenCount:200})
    // = ceil(100*0.0003 + 200*0.0018) = ceil(0.39) = 1  (KRW_PER_WALLET_TOKEN = 7)
    expect(Number(before!.balance) - Number(after!.balance)).toBe(1);
  });

  it('returns a friendly ok:false (no wallet debit) instead of throwing when generateContent rejects (rate limit / transient 503)', async () => {
    const freshUser = await createTestUser();
    await admin.rpc('apply_wallet_delta', { p_wallet_id: freshUser.id, p_delta: 1000, p_reference_type: 'test_grant', p_reference_id: 'grant-2', p_reason: 'test' });
    const client = createMockProvider({
      generateContent: async () => { throw new Error('503 UNAVAILABLE'); },
    });

    const result = await chat(admin, client, {
      ownerId: freshUser.id, workId, chapterId, providerId: 'gemini', model: 'gemini-3.5-flash',
      mentionedNodeIds: [], presetLevel: 'intermediate', styleId: 'concise-hemingway', genre: '판타지',
      precedingText: '어느 날...', chatHistory: [{ role: 'user', content: '이어서 써줘' }],
      idempotencyKey: crypto.randomUUID(),
    });

    expect(result).toEqual({ ok: false, status: 'failed', failureKind: 'unavailable', error: CHAT_COPY.unavailable });
    const { data: balance } = await admin.from('wallets').select('balance').eq('id', freshUser.id).single();
    expect(Number(balance!.balance)).toBe(1000);
    await deleteTestUser(freshUser.id);
  });

  it('stops BEFORE calling generateContent when the balance is already exhausted (D-13 hard-stop)', async () => {
    const freshUser = await createTestUser();
    let called = false;
    const client = createMockProvider({
      generateContent: async () => { called = true; return { text: 'x', finishReason: 'stop', refusal: null, usage: { inputTokens: 1, outputTokens: 1, thoughtsTokens: null, reported: { input: true, output: true } } }; },
    });

    const result = await chat(admin, client, {
      ownerId: freshUser.id, workId, chapterId, providerId: 'gemini', model: 'gemini-3.5-flash',
      mentionedNodeIds: [], presetLevel: 'intermediate', styleId: 'concise-hemingway', genre: '판타지',
      precedingText: '', chatHistory: [{ role: 'user', content: '안녕' }],
      idempotencyKey: crypto.randomUUID(),
    });

    expect(called).toBe(false);
    expect(result).toEqual({
      ok: false, status: 'failed', failureKind: 'insufficient_balance', error: CHAT_COPY.insufficient_balance, wasCapped: true, remainingBalance: 0,
    });
    await deleteTestUser(freshUser.id);
  });

  it('caps maxOutputTokens from the remaining balance BEFORE the call fires (D-13 partial-generation case)', async () => {
    const lowBalanceUser = await createTestUser();
    await admin.rpc('apply_wallet_delta', { p_wallet_id: lowBalanceUser.id, p_delta: 1, p_reference_type: 'test_grant', p_reference_id: 'low-1', p_reason: 'test' });

    let capturedMaxOutputTokens: number | null = null;
    let capturedSystemInstruction = '';
    let capturedContents = '';
    const client = createMockProvider({
      generateContent: async (params) => {
        capturedMaxOutputTokens = params.maxOutputTokens;
        capturedSystemInstruction = params.systemInstruction;
        capturedContents = params.contents;
        return { text: `[REPLY]\n일부만 생성됨\n[/REPLY]`, finishReason: 'max_tokens', refusal: null, usage: { inputTokens: 500, outputTokens: params.maxOutputTokens, thoughtsTokens: null, reported: { input: true, output: true } } };
      },
    });

    const result = await chat(admin, client, {
      ownerId: lowBalanceUser.id, workId, chapterId, providerId: 'gemini', model: 'gemini-3.5-flash',
      mentionedNodeIds: [], presetLevel: 'intermediate', styleId: 'concise-hemingway', genre: '판타지',
      precedingText: '', chatHistory: [{ role: 'user', content: '이어서 써줘' }],
      idempotencyKey: crypto.randomUUID(),
    });

    const expectedMax = computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: GEMINI_PRICING_USD_PER_MILLION['gemini-3.5-flash'],
      estimatedInputTokens: estimateInputTokens([capturedSystemInstruction, capturedContents], 'gemini'),
    });
    expect(capturedMaxOutputTokens).toBe(expectedMax);
    expect(capturedMaxOutputTokens).toBeGreaterThan(0);
    expect(capturedMaxOutputTokens).toBeLessThan(555);
    expect(result.ok).toBe(true);
    expect(result.wasCapped).toBe(true);
    expect(result.reply).toBe('일부만 생성됨');
    await deleteTestUser(lowBalanceUser.id);
  });

  it('returns a document proposal (not a draft) when the AI decides to propose a KB document', async () => {
    const client = createMockProvider({
      generateContent: async () => ({
        text: '[REPLY]\n이런 인물은 어떨까요?\n[DOCUMENT]\n카테고리: 인물\n이름: 오수진\n내용:\n다정한 동료.\n[/DOCUMENT]',
        finishReason: 'stop', refusal: null, usage: { inputTokens: 100, outputTokens: 200, thoughtsTokens: null, reported: { input: true, output: true } },
      }),
    });

    const result = await chat(admin, client, {
      ownerId: owner.id, workId, chapterId, providerId: 'gemini', model: 'gemini-3.5-flash',
      mentionedNodeIds: [], presetLevel: 'freeform', styleId: 'concise-hemingway', genre: '판타지',
      precedingText: '', chatHistory: [{ role: 'user', content: '동료 인물 하나 만들어줘' }],
      idempotencyKey: crypto.randomUUID(),
    });

    expect(result.ok).toBe(true);
    expect(result.draft).toBeNull();
    expect(result.proposal).toEqual({ category: '인물', name: '오수진', content: '다정한 동료.' });
  });

  describe('chat() idempotent debit against the real ledger (COST-01)', () => {
    async function grantedUser() {
      const user = await createTestUser();
      await admin.rpc('apply_wallet_delta', {
        p_wallet_id: user.id, p_delta: 1000, p_reference_type: 'test_grant', p_reference_id: 'grant', p_reason: 'test',
      });
      return user;
    }

    function input(userId: string, key: string) {
      return {
        ownerId: userId, workId, chapterId, providerId: 'gemini' as const, model: 'gemini-3.5-flash',
        mentionedNodeIds: [], presetLevel: 'intermediate' as const, styleId: 'concise-hemingway' as const, genre: '판타지',
        precedingText: '', chatHistory: [{ role: 'user' as const, content: '이어서 써줘' }],
        idempotencyKey: key,
      };
    }

    async function ledgerRows(userId: string, key: string) {
      const { data, count, error } = await admin
        .from('ledger_entries')
        .select('delta', { count: 'exact' })
        .eq('wallet_id', userId)
        .eq('reference_type', 'ai_generation')
        .eq('reference_id', key);
      if (error) throw error;
      return { rows: data ?? [], count: count ?? 0 };
    }

    async function balanceOf(userId: string) {
      const { data } = await admin.from('wallets').select('balance').eq('id', userId).single();
      return Number(data!.balance);
    }

    it('replay with the same key calls the provider once and leaves one ai_generation row', async () => {
      const user = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        const client = createMockProvider({ generateContent: async () => okResult('[REPLY]\n첫 응답', 100, 200) });

        const first = await chat(admin, client, input(user.id, KEY));
        expect(first.status).toBe('completed');
        expect(first.remainingBalance).toBe(999);

        const second = await chat(admin, client, input(user.id, KEY));
        expect(second.status).toBe('already_processed');
        expect(second.remainingBalance).toBe(999);

        expect(client.generateContent).toHaveBeenCalledTimes(1);
        expect((await ledgerRows(user.id, KEY)).count).toBe(1);
      } finally {
        await deleteTestUser(user.id);
      }
    });

    it('concurrent same-key calls debit once (wallet lease refuses the second)', async () => {
      const user = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        const client = createMockProvider({
          generateContent: async () => { await gate; return okResult('[REPLY]\n동시 응답', 100, 200); },
        });

        const both = Promise.all([chat(admin, client, input(user.id, KEY)), chat(admin, client, input(user.id, KEY))]);
        setTimeout(release, 50);
        const results = await both;

        // BUG-06: the per-wallet lease lets only one of them reach the provider.
        // The loser is refused by the lease, or (if the winner already finished on a slow DB) sees the
        // recorded key; either way exactly one generation completes.
        expect(results.filter((r) => r.status === 'completed')).toHaveLength(1);
        const loser = results.find((r) => r.status !== 'completed')!;
        expect(loser.failureKind === 'generation_in_progress' || loser.status === 'already_processed').toBe(true);
        expect((await ledgerRows(user.id, KEY)).count).toBe(1);
        expect(await balanceOf(user.id)).toBe(999);
      } finally {
        await deleteTestUser(user.id);
      }
    });

    // COST-02 reopen (11-09/11-10): formerly "writes a delta-0 row". Zero cost now leaves a completed
    // ai_usage marker (service_settled_at set by settle_service_ai_generation) and no ledger row.
    // Live-DB run is pending until 11-12 Task 1 (--project db, migration 0030 applied).
    it('zero-usage completion writes a completed usage marker (no ledger row) that blocks replay', async () => {
      const user = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        const client = createMockProvider({ generateContent: async () => okResult('[REPLY]\nx', 0, 0) });

        const first = await chat(admin, client, input(user.id, KEY));
        expect(first.status).toBe('completed');
        expect(first.remainingBalance).toBe(1000);
        expect((await ledgerRows(user.id, KEY)).count).toBe(0);
        const { data: usage, error: usageError } = await admin
          .from('ai_usage')
          .select('key_source, status, service_settled_at')
          .eq('owner_id', user.id)
          .eq('idempotency_key', KEY);
        expect(usageError).toBeNull();
        expect(usage).toHaveLength(1);
        expect(usage![0]).toMatchObject({ key_source: 'service', status: 'completed' });
        expect(usage![0].service_settled_at).not.toBeNull();
        expect(await balanceOf(user.id)).toBe(1000);

        const replay = await chat(admin, client, input(user.id, KEY));
        expect(replay.status).toBe('already_processed');
        expect(client.generateContent).toHaveBeenCalledTimes(1);
        expect(await balanceOf(user.id)).toBe(1000);
      } finally {
        await deleteTestUser(user.id);
      }
    });

    it('a key whose settlement drained the balance to 0 is replayed as already_processed', async () => {
      const user = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        const client = createMockProvider({ generateContent: async () => okResult('[REPLY]\n큰 응답', 100_000_000, 100_000_000) });

        const first = await chat(admin, client, input(user.id, KEY));
        expect(first.status).toBe('completed');
        expect(first.remainingBalance).toBe(0);

        const replay = await chat(admin, client, input(user.id, KEY));
        expect(replay.status).toBe('already_processed');
        expect(replay.remainingBalance).toBe(0);
        expect(client.generateContent).toHaveBeenCalledTimes(1);
        expect((await ledgerRows(user.id, KEY)).count).toBe(1);
      } finally {
        await deleteTestUser(user.id);
      }
    });

    it('a row for the same key on another wallet does not block this wallet', async () => {
      const userA = await grantedUser();
      const userB = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        const clientB = createMockProvider({ generateContent: async () => okResult('[REPLY]\nB', 100, 200) });
        const resultB = await chat(admin, clientB, input(userB.id, KEY));
        expect(resultB.status).toBe('completed');

        const clientA = createMockProvider({ generateContent: async () => okResult('[REPLY]\nA', 100, 200) });
        const resultA = await chat(admin, clientA, input(userA.id, KEY));
        expect(resultA.status).toBe('completed');
        expect(resultA.status).not.toBe('already_processed');
        expect(clientA.generateContent).toHaveBeenCalledTimes(1);

        expect((await ledgerRows(userA.id, KEY)).count).toBe(1);
        expect((await ledgerRows(userB.id, KEY)).count).toBe(1);
      } finally {
        await deleteTestUser(userA.id);
        await deleteTestUser(userB.id);
      }
    });

    it('structured refusal is debited by reported usage and returns no body', async () => {
      const user = await grantedUser();
      try {
        const KEY = crypto.randomUUID();
        const client = createMockProvider({
          generateContent: async () => ({
            text: '', finishReason: 'refusal', refusal: { stage: 'input', reasonCode: 'SAFETY' },
            usage: { inputTokens: 5000, outputTokens: 0, thoughtsTokens: null, reported: { input: true, output: false } },
          }),
        });

        const result = await chat(admin, client, input(user.id, KEY));
        expect(result.status).toBe('refused');
        expect(result.refusal?.debitAmount).toBe(2);
        expect(result.remainingBalance).toBe(998);
        expect('reply' in result).toBe(false);

        const { data: rows, count, error } = await admin
          .from('ledger_entries')
          .select('delta', { count: 'exact' })
          .eq('wallet_id', user.id)
          .eq('reference_type', 'ai_generation')
          .eq('reference_id', KEY);
        expect(error).toBeNull();
        expect(count).toBe(1);
        expect(Number(rows![0].delta)).toBe(-2);
      } finally {
        await deleteTestUser(user.id);
      }
    });
  });
});
