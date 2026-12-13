import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { z } from 'zod';
import { getMcpPublicOrigin, readMcpAuthExtra, verifyMcpToken } from '@/lib/mcp/auth';
import { createMcpDbClient } from '@/lib/mcp/db-client';
import { MCP_READ_ANNOTATIONS } from '@/lib/mcp/tool-runtime';
import { registerKbTools } from '@/lib/mcp/tools/kb';
import { registerProposalTools } from '@/lib/mcp/tools/proposals';
import { registerWorkTools } from '@/lib/mcp/tools/works';
import { registerWritingContextTools } from '@/lib/mcp/tools/writing-context';

// Nine tools: seven read-only (Phase 12 whoami (D-16) plus the Phase 13 work/KB/context
// readers) and two Phase 14 proposal writers that only add pending rows (D-P14-06). No tool
// edits a chapter or KB node directly or creates a chapter. Every one sits behind
// withMcpAuth(required) below, so the signature and live grant are re-checked per request
// before any tool runs; tools take identity only from that AuthInfo.
/** BUG-04 (0045): one row of the caller's own profile, read through the live-grant RPC only. */
const whoamiRowSchema = z.array(z.object({ user_id: z.string(), pen_name: z.string().nullable() })).length(1);

async function readPenName(token: string, userId: string): Promise<string | null | undefined> {
  const { data, error } = await createMcpDbClient(token).rpc('mcp_whoami');
  if (error) return undefined;
  const parsed = whoamiRowSchema.safeParse(data);
  // The RPC row must be the verified bearer's own; anything else fails the call.
  if (!parsed.success || parsed.data[0].user_id !== userId) return undefined;
  return parsed.data[0].pen_name;
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'whoami',
      {
        title: '연결된 작가 확인',
        description: '이 연결을 승인한 NovelScript 작가 계정의 사용자 ID와 필명(penName)을 반환합니다. 이메일은 반환하지 않습니다. 읽기 전용입니다.',
        // No arguments: the identity comes only from the verified bearer, never from the request.
        inputSchema: z.strictObject({}),
        annotations: MCP_READ_ANNOTATIONS,
      },
      async (_args, ctx) => {
        const info = ctx.http?.authInfo;
        const identity = readMcpAuthExtra(info);
        if (!identity || !info?.token) {
          return { isError: true, content: [{ type: 'text', text: '인증 정보를 확인할 수 없습니다.' }] };
        }
        // Fail closed: no partial answer without the pen name check.
        const penName = await readPenName(info.token, identity.userId).catch(() => undefined);
        if (penName === undefined) {
          return { isError: true, content: [{ type: 'text', text: '계정 정보를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }] };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ userId: identity.userId, penName }) }] };
      },
    );
    registerWorkTools(server); // list_works, list_chapters, get_chapter
    registerKbTools(server); // search_kb, get_kb_document
    registerWritingContextTools(server); // get_writing_context
    registerProposalTools(server); // save_draft, propose_kb_document
  },
  { serverInfo: { name: 'novelscript', version: '0.1.0' } },
);

const RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource/mcp';

async function handle(req: Request): Promise<Response> {
  // withMcpAuth's resourceUrl is the ORIGIN (resource_metadata = origin + path), unlike the
  // PRM's resource, which is the full /mcp URL (12-01 design input 1). Without an explicit
  // origin mcp-handler would trust x-forwarded-* headers, so refuse to serve instead.
  const origin = getMcpPublicOrigin();
  if (!origin) {
    return Response.json({ error: 'server_error', error_description: 'MCP endpoint is not configured' }, { status: 503 });
  }
  const authed = withMcpAuth(handler, verifyMcpToken, {
    // Mandatory: the default (false) lets token-less requests reach the tools.
    required: true,
    resourceMetadataPath: RESOURCE_METADATA_PATH,
    resourceUrl: origin,
  });
  return authed(req);
}

export { handle as GET, handle as POST };
