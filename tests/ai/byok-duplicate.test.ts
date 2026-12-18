import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// Phase 11 BUG-02: BYOK resend and concurrent duplicate guard (ai_usage lookup + key-scoped lease).
const adminState = vi.hoisted(() => ({ client: null as unknown }));
const mentionsMock = vi.hoisted(() => ({ fail: false }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminState.client }));
vi.mock('@/lib/ai/mentions', () => ({
  getMentionedNodesContent: async () => {
    if (mentionsMock.fail) throw new Error('mention lookup failed');
    return [];
  },
}));

import { chat, type ChatInput } from '@/lib/ai/chat';
import { CHAT_COPY } from '@/lib/ai/chat-result';
import { GENERATION_LEASE_TTL_SECONDS, preflightPaidGeneration, settlePaidGeneration } from '@/lib/ai/paid-generation';
import { ProviderCallError } from '@/lib/ai/providers/errors';
import type { GenerationRoute } from '@/lib/ai/providers/byok';
import type { ProviderClient } from '@/lib/ai/providers/types';
import { createFakeLedgerAdmin, type FakeLedgerOptions } from '../helpers/fake-ledger-admin';
import { createMockProvider, okResult } from '../helpers/mock-provider';

const OWNER = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const KEY = '60000000-0000-4000-8000-000000000001';
const KEY_2 = '60000000-0000-4000-8000-000000000002';

const session = {
  rpc: async () => ({ data: { can_write: true, reason: 'ok', sanctioned_until: null }, error: null }),
} as unknown as SupabaseClient;

function setup(opts: FakeLedgerOptions) {
  const admin = createFakeLedgerAdmin(opts);
  adminState.client = admin.client;
  return admin;
}

function makeByokProvider(overrides: Parameters<typeof createMockProvider>[0] = {}) {
  return { ...createMockProvider(overrides), provider: 'openai' as const };
}

function byokRoute(client: ProviderClient): Extract<GenerationRoute, { kind: 'byok' }> {
  return {
    kind: 'byok',
    selection: { providerId: 'openai', model: 'gpt-4o-mini', keySource: 'byok' },
    keyId: 'key-current',
    client,
  };
}

function byokChatInput(client: ProviderClient, overrides: Partial<ChatInput> = {}): ChatInput {
  return {
    ownerId: OWNER,
    workId: '20000000-0000-4000-8000-000000000001',
    chapterId: '30000000-0000-4000-8000-000000000001',
    providerId: 'openai',
    model: 'gpt-4o-mini',
    mentionedNodeIds: [],
    presetLevel: 'beginner',
    styleId: 'concise-hemingway',
    genre: '판타지',
    precedingText: '어느 날',
    chatHistory: [{ role: 'user', content: '이어서 써줘' }],
    idempotencyKey: KEY,
    route: byokRoute(client),
    ...overrides,
  };
}

const rpcNames = (admin: ReturnType<typeof createFakeLedgerAdmin>) => admin.rpc.mock.calls.map(([name]) => name);
const fromTables = (admin: ReturnType<typeof createFakeLedgerAdmin>) => admin.from.mock.calls.map(([table]) => table);

describe('BYOK duplicate and concurrency guard (Phase 11 BUG-02)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mentionsMock.fail = false;
  });

  it('(a) returns already_processed without calling provider or lock when a completed BYOK usage row exists', async () => {
    const admin = setup({
      balances: { [OWNER]: 0 },
      usage: [{ owner_id: OWNER, idempotency_key: KEY, key_source: 'byok', status: 'completed', service_settled_at: null }],
    });
    const provider = makeByokProvider();
    const result = await chat(session, provider, byokChatInput(provider));

    expect(result).toEqual({ ok: false, status: 'already_processed', error: CHAT_COPY.processedTitle });
    expect(result).not.toHaveProperty('remainingBalance');
    expect(provider.generateContent).not.toHaveBeenCalled();
    expect(rpcNames(admin)).not.toContain('acquire_byok_generation_lock');
    expect(fromTables(admin)).not.toContain('wallets');
    expect(fromTables(admin)).not.toContain('ledger_entries');
  });

  it('(a) sequential BYOK resend calls provider once and answers the second with already_processed', async () => {
    const admin = setup({ balances: { [OWNER]: 0 } });
    const provider = makeByokProvider({ generateContent: async () => okResult('[REPLY]\n응답') });

    const first = await chat(session, provider, byokChatInput(provider));
    const second = await chat(session, provider, byokChatInput(provider));

    expect(first).toMatchObject({ ok: true, status: 'completed', reply: '응답' });
    expect(second).toEqual({ ok: false, status: 'already_processed', error: CHAT_COPY.processedTitle });
    expect(provider.generateContent).toHaveBeenCalledTimes(1);
    expect(admin.state.byokLocks).toEqual({});
  });

  it('(a) blocks BYOK replay when the same key was already settled on the service path, but ignores unsettled telemetry', async () => {
    const settledAdmin = setup({
      balances: { [OWNER]: 0 },
      usage: [{ owner_id: OWNER, idempotency_key: KEY, key_source: 'service', status: 'completed', service_settled_at: '2026-12-18T00:00:00Z' }],
    });
    const p1 = makeByokProvider();
    expect(await chat(session, p1, byokChatInput(p1))).toEqual({ ok: false, status: 'already_processed', error: CHAT_COPY.processedTitle });
    expect(p1.generateContent).not.toHaveBeenCalled();
    expect(rpcNames(settledAdmin)).not.toContain('acquire_byok_generation_lock');

    const telemetryAdmin = setup({
      balances: { [OWNER]: 0 },
      usage: [{ owner_id: OWNER, idempotency_key: KEY, key_source: 'service', status: 'completed', service_settled_at: null }],
    });
    const p2 = makeByokProvider();
    expect((await chat(session, p2, byokChatInput(p2))).status).toBe('completed');
    expect(p2.generateContent).toHaveBeenCalledTimes(1);
    expect(telemetryAdmin.state.byokLocks).toEqual({});
  });

  it('(b) blocks a concurrent BYOK request for the same key with generation_in_progress and calls provider once', async () => {
    const admin = setup({ balances: { [OWNER]: 0 } });
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((r) => { releaseBarrier = r; });
    const provider = makeByokProvider({
      generateContent: async () => {
        await barrier;
        return okResult('[REPLY]\n동시 응답');
      },
    });

    const first = chat(session, provider, byokChatInput(provider));
    await vi.waitFor(() => expect(provider.generateContent).toHaveBeenCalledTimes(1));

    const second = await chat(session, provider, byokChatInput(provider));
    expect(second).toEqual({
      ok: false, status: 'failed', failureKind: 'generation_in_progress', error: CHAT_COPY.generation_in_progress,
    });

    releaseBarrier();
    const firstResult = await first;
    expect(firstResult).toMatchObject({ ok: true, status: 'completed', reply: '동시 응답' });
    expect(provider.generateContent).toHaveBeenCalledTimes(1);
    expect(admin.state.byokLocks).toEqual({});
  });

  it('(b) allows concurrent BYOK requests for different keys, different owners, or alongside a service wallet lock', async () => {
    const admin = setup({ balances: { [OWNER]: 1000, [OTHER]: 0 } });
    // Simulate a service generation holding the wallet lock for OWNER.
    admin.state.locks[OWNER] = 'service-holder-token';

    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((r) => { releaseBarrier = r; });
    const slow = makeByokProvider({ generateContent: async () => { await barrier; return okResult('[REPLY]\n1'); } });
    const fast = makeByokProvider({ generateContent: async () => okResult('[REPLY]\n2') });
    const otherOwnerProvider = makeByokProvider({ generateContent: async () => okResult('[REPLY]\n3') });

    const first = chat(session, slow, byokChatInput(slow, { idempotencyKey: KEY }));
    await vi.waitFor(() => expect(slow.generateContent).toHaveBeenCalledTimes(1));

    const secondKey = await chat(session, fast, byokChatInput(fast, { idempotencyKey: KEY_2 }));
    const otherOwner = await chat(session, otherOwnerProvider, byokChatInput(otherOwnerProvider, { ownerId: OTHER, idempotencyKey: KEY }));
    expect(secondKey.status).toBe('completed');
    expect(otherOwner.status).toBe('completed');

    releaseBarrier();
    expect((await first).status).toBe('completed');
    expect(admin.state.byokLocks).toEqual({});
    expect(admin.state.locks[OWNER]).toBe('service-holder-token');
  });

  it('(c) re-checks completion under the BYOK lock and releases the lock if found or errored', async () => {
    const foundAdmin = setup({
      balances: { [OWNER]: 0 },
      beforeByokAcquire: (s) => {
        s.usage.push({ owner_id: OWNER, idempotency_key: KEY, key_source: 'byok', status: 'completed', service_settled_at: null });
      },
    });
    const provider = makeByokProvider();
    const foundResult = await chat(session, provider, byokChatInput(provider));
    expect(foundResult).toEqual({ ok: false, status: 'already_processed', error: CHAT_COPY.processedTitle });
    expect(provider.generateContent).not.toHaveBeenCalled();
    expect(rpcNames(foundAdmin)).toEqual(['acquire_byok_generation_lock', 'release_byok_generation_lock']);
    expect(foundAdmin.state.byokLocks).toEqual({});

    const errorAdmin = setup({ balances: { [OWNER]: 0 }, usageLookupError: [2] });
    const errResult = await chat(session, provider, byokChatInput(provider));
    expect(errResult).toEqual({ ok: false, status: 'failed', failureKind: 'unavailable', error: CHAT_COPY.unavailable });
    expect(provider.generateContent).not.toHaveBeenCalled();
    expect(rpcNames(errorAdmin)).toEqual(['acquire_byok_generation_lock', 'release_byok_generation_lock']);
    expect(errorAdmin.state.byokLocks).toEqual({});
  });

  it('(d) releases the BYOK lock once on normal completion, provider failure, and exceptions before settle', async () => {
    // Normal path: release is idempotent across settlePaidGeneration and chat() finally blocks.
    const normalAdmin = setup({ balances: { [OWNER]: 0 } });
    const okProvider = makeByokProvider();
    expect((await chat(session, okProvider, byokChatInput(okProvider))).status).toBe('completed');
    expect(rpcNames(normalAdmin).filter((n) => n === 'release_byok_generation_lock')).toHaveLength(1);
    expect(normalAdmin.state.byokLocks).toEqual({});

    // Provider error: releases lock and leaves key retryable.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failAdmin = setup({ balances: { [OWNER]: 0 } });
    const failProvider = makeByokProvider();
    failProvider.generateContent
      .mockRejectedValueOnce(new ProviderCallError({ provider: 'openai', status: 503, kind: 'unavailable', providerErrorCode: 'UNAVAILABLE' }))
      .mockResolvedValueOnce(okResult('[REPLY]\n재시도 성공'));
    expect((await chat(session, failProvider, byokChatInput(failProvider))).failureKind).toBe('unavailable');
    expect(failAdmin.state.byokLocks).toEqual({});
    expect((await chat(session, failProvider, byokChatInput(failProvider))).status).toBe('completed');
    expect(failAdmin.state.byokLocks).toEqual({});

    // Unexpected throw inside settle callback: releases lock.
    const throwAdmin = setup({ balances: { [OWNER]: 0 } });
    const p = makeByokProvider();
    const route = byokRoute(p);
    const id = { ownerId: OWNER, idempotencyKey: KEY, providerId: 'openai' as const, model: 'gpt-4o-mini' };
    const pre = await preflightPaidGeneration(session, id, route);
    if (!pre.ok) throw new Error('expected BYOK preflight to succeed');
    const settled = await settlePaidGeneration(p, pre.ctx, { ...id, ledgerReason: 'test' }, async () => { throw new Error('boom'); });
    expect(settled.kind).toBe('terminal');
    expect(rpcNames(throwAdmin).filter((n) => n === 'release_byok_generation_lock')).toHaveLength(1);
    expect(throwAdmin.state.byokLocks).toEqual({});

    // Throw BEFORE settlePaidGeneration (in mentions lookup): chat() finally still releases the lock.
    const earlyAdmin = setup({ balances: { [OWNER]: 0 } });
    mentionsMock.fail = true;
    await expect(chat(session, makeByokProvider(), byokChatInput(makeByokProvider()))).rejects.toThrow('mention lookup failed');
    expect(rpcNames(earlyAdmin).filter((n) => n === 'release_byok_generation_lock')).toHaveLength(1);
    expect(earlyAdmin.state.byokLocks).toEqual({});
  });

  it('(d) logs release failure without leaking secrets or breaking the completed result', async () => {
    for (const byokReleaseError of [true, 'throw'] as const) {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      setup({ balances: { [OWNER]: 0 }, byokReleaseError });
      const provider = makeByokProvider({ generateContent: async () => okResult('[REPLY]\nSECRET-BODY-TEXT') });
      const result = await chat(session, provider, byokChatInput(provider));
      expect(result).toMatchObject({ ok: true, status: 'completed', reply: 'SECRET-BODY-TEXT' });
      expect(errorSpy).toHaveBeenCalledWith('[ai] byok generation lease release failed', { stage: 'byok_lease_release' });
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('SECRET-BODY-TEXT');
      errorSpy.mockRestore();
    }
  });

  it('(e) never reads or writes wallets, ledger_entries, or service wallet locks even with no wallet row (BYOK-06)', async () => {
    const admin = setup({ balances: {} });
    const provider = makeByokProvider();
    const result = await chat(session, provider, byokChatInput(provider));

    expect(result.status).toBe('completed');
    expect(result).not.toHaveProperty('remainingBalance');
    expect(fromTables(admin)).not.toContain('wallets');
    expect(fromTables(admin)).not.toContain('ledger_entries');
    expect(rpcNames(admin)).not.toContain('acquire_ai_generation_lock');
    expect(rpcNames(admin)).not.toContain('release_ai_generation_lock');
    expect(rpcNames(admin)).not.toContain('apply_wallet_delta');
    expect(rpcNames(admin)).not.toContain('settle_service_ai_generation');
    expect(admin.rpc.mock.calls.find(([name]) => name === 'acquire_byok_generation_lock')?.[1]).toEqual({
      p_owner_id: OWNER,
      p_idempotency_key: KEY,
      p_owner_token: expect.any(String),
      p_ttl_seconds: GENERATION_LEASE_TTL_SECONDS,
    });
  });

  it('(f) fails closed with unavailable when completion lookup or BYOK lock RPC errors', async () => {
    const lookupAdmin = setup({ balances: { [OWNER]: 0 }, usageLookupError: true });
    const p1 = makeByokProvider();
    const lookupResult = await chat(session, p1, byokChatInput(p1));
    expect(lookupResult).toEqual({ ok: false, status: 'failed', failureKind: 'unavailable', error: CHAT_COPY.unavailable });
    expect(p1.generateContent).not.toHaveBeenCalled();
    expect(rpcNames(lookupAdmin)).not.toContain('acquire_byok_generation_lock');
    expect(JSON.stringify(lookupResult)).not.toContain('DB-SENTINEL');

    for (const byokLock of ['rpc', 'throw'] as const) {
      setup({ balances: { [OWNER]: 0 }, byokLock });
      const p2 = makeByokProvider();
      const lockResult = await chat(session, p2, byokChatInput(p2));
      expect(lockResult).toEqual({ ok: false, status: 'failed', failureKind: 'unavailable', error: CHAT_COPY.unavailable });
      expect(p2.generateContent).not.toHaveBeenCalled();
    }
  });
});
