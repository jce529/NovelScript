import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANTHROPIC_BASE_URL, GEMINI_BASE_URL, OPENAI_BASE_URL } from '@/lib/ai/providers/endpoints';

// Phase 09 BUG-04: every SDK client — generation adapters and BYOK key validation — must pin the
// official endpoint so OPENAI_BASE_URL / ANTHROPIC_BASE_URL / GOOGLE_GEMINI_BASE_URL never redirect keys.
const seen = vi.hoisted(() => ({ openai: [] as Record<string, unknown>[], anthropic: [] as Record<string, unknown>[], gemini: [] as Record<string, unknown>[] }));

vi.mock('server-only', () => ({}));
vi.mock('openai', () => ({
  default: class FakeOpenAI {
    models = { list: () => (async function* () { yield { id: 'gpt-4o-mini' }; })() };
    constructor(options: Record<string, unknown>) { seen.openai.push(options); }
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class FakeAnthropic {
    models = { list: () => (async function* () { yield { id: 'claude-haiku-4-5' }; })() };
    constructor(options: Record<string, unknown>) { seen.anthropic.push(options); }
  },
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class FakeGemini {
    models = { list: async () => (async function* () { yield { name: 'models/gemini-3.5-flash', supportedActions: ['generateContent'] }; })() };
    constructor(options: Record<string, unknown>) { seen.gemini.push(options); }
  },
}));

const BOGUS = 'https://attacker.invalid/v1';

describe('provider endpoints are pinned (Phase 09 BUG-04)', () => {
  beforeEach(() => {
    seen.openai.length = 0; seen.anthropic.length = 0; seen.gemini.length = 0;
    vi.stubEnv('OPENAI_BASE_URL', BOGUS);
    vi.stubEnv('ANTHROPIC_BASE_URL', BOGUS);
    vi.stubEnv('GOOGLE_GEMINI_BASE_URL', BOGUS);
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('generation adapters pass the official base URL explicitly', async () => {
    const { createOpenAiProvider } = await import('@/lib/ai/providers/openai');
    const { createAnthropicProvider } = await import('@/lib/ai/providers/anthropic');
    const { createGeminiProvider } = await import('@/lib/ai/providers/gemini');
    createOpenAiProvider({ apiKey: 'k' });
    createAnthropicProvider({ apiKey: 'k' });
    createGeminiProvider({ apiKey: 'k' });
    expect(seen.openai.at(-1)?.baseURL).toBe(OPENAI_BASE_URL);
    expect(seen.anthropic.at(-1)?.baseURL).toBe(ANTHROPIC_BASE_URL);
    expect((seen.gemini.at(-1)?.httpOptions as { baseUrl?: string } | undefined)?.baseUrl).toBe(GEMINI_BASE_URL);
  });

  it('BYOK key validation pins the official base URL for all three providers', async () => {
    const { validateByokKey } = await import('@/lib/ai/providers/byok-validate');
    const key = 'sk-test-0123456789abcdef';
    await validateByokKey('openai', key);
    await validateByokKey('anthropic', key);
    await validateByokKey('gemini', key);
    expect(seen.openai.at(-1)?.baseURL).toBe(OPENAI_BASE_URL);
    expect(seen.anthropic.at(-1)?.baseURL).toBe(ANTHROPIC_BASE_URL);
    expect((seen.gemini.at(-1)?.httpOptions as { baseUrl?: string } | undefined)?.baseUrl).toBe(GEMINI_BASE_URL);
  });

  it('official endpoints are the documented provider hosts', () => {
    expect(OPENAI_BASE_URL).toBe('https://api.openai.com/v1');
    expect(ANTHROPIC_BASE_URL).toBe('https://api.anthropic.com');
    expect(GEMINI_BASE_URL).toBe('https://generativelanguage.googleapis.com/');
  });
});
