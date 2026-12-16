import { getMcpPublicOrigin } from '@/lib/mcp/auth';
import { listMcpConnections } from '@/lib/mcp/connections';
import { getWriterSettingsViewer } from '@/lib/settings/viewer';
import ConnectionCards from '@/app/studio/settings/mcp-connections/ConnectionCards';

/**
 * 32-07 (D-04·D-14): the former /studio/settings/mcp-connections body inside the settings hub.
 * Same list, disconnect flow and copy; the hub shell owns the header/main/h1, so the title is an h2.
 * Writer-only via app/settings/writer/layout.tsx.
 */
export default async function WriterAiConnectorsPage() {
  const { supabase, user } = await getWriterSettingsViewer();

  const result = await listMcpConnections(supabase, user.id);
  const origin = getMcpPublicOrigin();
  const connectorUrl = origin ? `${origin}/mcp` : '';

  return <>
    <div>
      <h2 className="text-xl font-semibold leading-snug">AI 커넥터</h2>
      <p className="mt-2 text-sm text-muted-foreground">Claude 같은 외부 AI가 내 NovelScript 계정에 연결된 목록이에요. 연결을 해제하면 다음 호출부터 차단돼요.</p>
    </div>
    <ConnectionCards initialConnections={result.connections} loadError={!result.ok} connectorUrl={connectorUrl} />
  </>;
}
