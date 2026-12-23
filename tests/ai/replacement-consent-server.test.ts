import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Phase 9 BUG-02: a call that would move from the writer's BYOK key to the service key must not leave
 * the server before explicit consent. Unlike chat-action.test.ts the real resolveGenerationRoute runs
 * here; only the DB, the provider factories and the generation functions are fakes.
 */
const OPENAI_BYOK = { providerId: 'openai', model: 'gpt-4o-mini', keySource: 'byok' } as const;
const OPENAI_SERVICE = { ...OPENAI_BYOK, keySource: 'service' } as const;
const connected = { id: 'key-1', provider: 'openai', status: 'connected', model_ids: ['gpt-4o-mini'] };

const h = vi.hoisted(() => ({
  key: null as Record<string, unknown> | null,
  keyError: null as { message: string } | null,
  secret: null as string | null,
  platform: vi.fn(), withKey: vi.fn(), chat: vi.fn(), regenerate: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'owner' } }, error: null }) },
  from: (table: string) => {
    const query: Record<string, unknown> = {
      select: () => query, eq: () => query, is: () => query,
      maybeSingle: async () => table === 'byok_keys' ? { data: h.key, error: h.keyError } : { data: { id: 'owned' }, error: null },
    };
    return query;
  },
}) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: async () => ({ data: h.secret, error: null }) }) }));
vi.mock('@/lib/ai/providers/registry', () => ({ createPlatformProvider: h.platform, createProviderWithApiKey: h.withKey }));
vi.mock('@/lib/ai/providers/service-availability', () => ({ getServiceAvailability: () => ({ gemini: true, openai: true, anthropic: true }) }));
vi.mock('@/lib/auth/write-access', () => ({ checkWriteAccess: async () => ({ ok: true }) }));
vi.mock('@/lib/ai/chat', () => ({ chat: h.chat }));
vi.mock('@/lib/ai/document-regenerate', () => ({ regenerateDocumentWithTemplate: h.regenerate }));
vi.mock('@/lib/ai/decision/activation', () => ({ getAiDocPlanningMode: async () => ({ mode: 'off' }) }));

import { chatAction, regenerateDocumentWithTemplateAction } from '@/app/studio/[workId]/chapters/[chapterId]/actions';

const ID = '11111111-1111-4111-8111-111111111111';
const entries = {
  chat: {
    generate: h.chat,
    call: (extra: Record<string, unknown>) => chatAction({
      workId: ID, chapterId: 'c1', ...OPENAI_BYOK, mentionedNodeIds: [], presetLevel: 'beginner', styleId: 'concise-hemingway',
      genre: '판타지', precedingText: '', chatHistory: [{ role: 'user', content: 'hi' }], idempotencyKey: ID, ...extra,
    } as never),
  },
  regenerate: {
    generate: h.regenerate,
    call: (extra: Record<string, unknown>) => regenerateDocumentWithTemplateAction({
      workId: ID, proposal: { category: '인물', name: '미라', content: '# 미라' }, templateId: null, targetFolderId: ID,
      ...OPENAI_BYOK, idempotencyKey: ID, presetLevel: 'beginner', styleId: 'concise-hemingway', genre: '판타지', ...extra,
    }),
  },
};

beforeEach(() => {
  h.key = null; h.keyError = null; h.secret = null;
  for (const fn of [h.platform, h.withKey, h.chat, h.regenerate]) fn.mockReset();
  h.platform.mockReturnValue({ provider: 'service-client' });
  h.withKey.mockReturnValue({ provider: 'byok-client' });
  h.chat.mockResolvedValue({ ok: true, status: 'completed', reply: 'r' });
  h.regenerate.mockResolvedValue({ ok: true, content: 'c', name: 'n' });
});

describe.each(['chat', 'regenerate'] as const)('%s: no service-key call before consent', (name) => {
  const { call, generate } = entries[name];
  const expectNothingSent = () => {
    expect(h.platform).not.toHaveBeenCalled();
    expect(h.withKey).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  };

  it.each([
    ['the key was deleted', () => { h.key = null; }],
    ['the key failed verification', () => { h.key = { ...connected, status: 'failed' }; }],
    ['the model is not on the key', () => { h.key = { ...connected, model_ids: [] }; }],
    ['the key lookup errors', () => { h.key = connected; h.keyError = { message: 'boom' }; }],
    ['the secret cannot be read', () => { h.key = connected; h.secret = null; }],
  ])('refuses when %s', async (_label, arrange) => {
    arrange();
    expect(await call({})).toMatchObject({ ok: false, kind: 'replacement_required', replacement: OPENAI_SERVICE });
    expectNothingSent();
  });

  it.each([
    ['a replacement without the consent flag', { replacementSelection: OPENAI_SERVICE }],
    ['consent set to false', { replacementConsent: false, replacementSelection: OPENAI_SERVICE }],
    ['consent without a replacement', { replacementConsent: true }],
    ['consent to something the server did not offer', { replacementConsent: true, replacementSelection: { providerId: 'anthropic', model: 'claude-sonnet-5', keySource: 'service' } }],
  ])('refuses %s', async (_label, extra) => {
    expect(await call(extra)).toMatchObject({ ok: false, kind: 'replacement_required' });
    expectNothingSent();
  });

  it('uses the service key only for the exact offer the writer agreed to', async () => {
    await call({ replacementConsent: true, replacementSelection: OPENAI_SERVICE });
    expect(h.platform).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][2].route).toMatchObject({ kind: 'service', selection: OPENAI_SERVICE });
  });

  it('keeps using the BYOK key while it works, even if a stale consent rides along', async () => {
    h.key = connected; h.secret = 'fake-secret';
    await call({ replacementConsent: true, replacementSelection: OPENAI_SERVICE });
    expect(h.platform).not.toHaveBeenCalled();
    expect(generate.mock.calls[0][2].route).toMatchObject({ kind: 'byok' });
  });
});
