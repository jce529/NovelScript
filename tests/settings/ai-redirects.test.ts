import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));

import AiProvidersSettingsRedirect from '@/app/studio/settings/ai-providers/page';
import McpConnectionsSettingsRedirect from '@/app/studio/settings/mcp-connections/page';

// 32-07 (D-04): the old AI settings addresses only redirect into the settings hub.
describe('old AI settings URLs', () => {
  it('ai-providers -> /settings/writer/ai, keeping saved/error only', async () => {
    await expect(AiProvidersSettingsRedirect({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/settings/writer/ai');
    await expect(AiProvidersSettingsRedirect({ searchParams: Promise.resolve({ saved: '1' }) }))
      .rejects.toThrow('REDIRECT:/settings/writer/ai?saved=1');
    await expect(AiProvidersSettingsRedirect({ searchParams: Promise.resolve({ error: ['1', '2'], other: 'x' } as never) }))
      .rejects.toThrow(/^REDIRECT:\/settings\/writer\/ai\?error=1$/);
  });

  it('mcp-connections -> /settings/writer/ai/connectors, keeping the query', async () => {
    await expect(McpConnectionsSettingsRedirect({ searchParams: Promise.resolve({}) }))
      .rejects.toThrow('REDIRECT:/settings/writer/ai/connectors');
    await expect(McpConnectionsSettingsRedirect({ searchParams: Promise.resolve({ error: 'load' }) }))
      .rejects.toThrow('REDIRECT:/settings/writer/ai/connectors?error=load');
  });

  it('the hub pages exist under the writer guard', () => {
    expect(existsSync('app/settings/writer/ai/page.tsx')).toBe(true);
    expect(existsSync('app/settings/writer/ai/connectors/page.tsx')).toBe(true);
    expect(existsSync('app/settings/writer/layout.tsx')).toBe(true);
  });

  it('the AI key page has no AI 커넥터 link: the hub menu already offers it', () => {
    const src = readFileSync('app/settings/writer/ai/page.tsx', 'utf8');
    expect(src).not.toContain('/connectors');
    expect(src).not.toContain('AI 커넥터 관리');
  });
});
