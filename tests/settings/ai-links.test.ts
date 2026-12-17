import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KEY_MANAGEMENT_HREF } from '@/components/ai/model-picker';
import { AI_CONNECTORS_HREF, AI_PROVIDER_SETTINGS_HREF } from '@/components/proposals/refine-model';

const EDITED_AI_LINK_SOURCES = [
  'components/ai/model-picker.tsx',
  'components/proposals/refine-model.ts',
  'components/proposals/inbox.tsx',
  'components/proposals/proposal-queue.tsx',
  'app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanel.tsx',
  'app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanelNotice.tsx',
  'app/studio/[workId]/chapters/[chapterId]/ai-panel/DefaultFallbackNotice.tsx',
  'lib/ai/chat-request.ts',
] as const;

// 32-09 (HUB-07): all functional AI provider and connector links point into the settings hub.
describe('AI settings hub links', () => {
  it('exports hub paths for AI providers and connectors', () => {
    expect(KEY_MANAGEMENT_HREF).toBe('/settings/writer/ai');
    expect(AI_PROVIDER_SETTINGS_HREF).toBe('/settings/writer/ai');
    expect(AI_CONNECTORS_HREF).toBe('/settings/writer/ai/connectors');
  });

  it('leaves no legacy AI settings paths in the updated source files', () => {
    for (const file of EDITED_AI_LINK_SOURCES) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toContain('/studio/settings/ai-providers');
      expect(source, file).not.toContain('/studio/settings/mcp-connections');
    }
  });
});
