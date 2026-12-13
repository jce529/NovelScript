import { readFileSync } from 'node:fs';

/**
 * Sandbox-schema suites replay a subset of migrations (no 0039) into `schema`. Since 0051..0058
 * call public.mcp_reject_oauth_caller() (D-17), they need that guard first. This returns the exact
 * 0039 definition, moved into `schema` like the other replayed migrations, so the sandbox runs the
 * real guard (browser/anon pass, a JWT with client_id gets 42501) rather than a stub.
 */
export function sandboxOAuthGuardSql(schema: string): string {
  const source = readFileSync('supabase/migrations/0039_mcp_read_boundary.sql', 'utf8').replace(/\r\n/g, '\n');
  const definition = source.match(
    /create or replace function public\.mcp_reject_oauth_caller\(\)[\s\S]*?\n\$\$;\n/,
  )?.[0];
  if (!definition) throw new Error('0039 no longer defines public.mcp_reject_oauth_caller()');
  return definition.replaceAll('public.', `${schema}.`)
    + `revoke all on function ${schema}.mcp_reject_oauth_caller() from public, anon, authenticated, service_role;\n`;
}
