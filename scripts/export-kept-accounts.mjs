// A-03: 정리 뒤에도 남길 계정 3개의 계정 데이터를 PC 파일로 저장한다. DB에서는 읽기만 한다.
//   node --env-file=<.env 경로> scripts/export-kept-accounts.mjs --expect-ref <ref> --out <저장소 밖 폴더>
// 화면에는 행 개수만 출력한다. 파일에는 이메일이 들어 있으므로 커밋하거나 공유하지 않는다.
// 넣지 않는 것: 비밀번호 해시, 세션·토큰, BYOK 키 값·secret_id·끝자리 표시, 토스 결제 키. 작품과 회차도 넣지 않는다.
import postgres from 'postgres';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEEP = ['ded56b8a-c145-437d-89f7-7470d40b13e8', '70830afd-f85b-4810-a568-3abb6327ac4a', '8ef968f3-1aac-4ba7-ac50-d7698759f6a4'];
const FORBIDDEN_KEY = /password|token|secret|payment_key|idempotency|masked_hint/i;
const TOKEN_COUNT_COLUMNS = new Set(['token_amount', 'input_tokens', 'output_tokens', 'thoughts_tokens']); // 수량이라 비밀이 아니다

const argv = process.argv.slice(2);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const fail = (code, message) => { console.error(message); process.exit(code); };
const expectRef = value('--expect-ref');
const out = value('--out');
const url = process.env.SUPABASE_DB_URL;
if (!url || !expectRef || !out) fail(2, 'SUPABASE_DB_URL(--env-file), --expect-ref, --out이 필요합니다.');
if (expectRef.length < 8 || !url.includes(expectRef)) fail(3, '접속 대상이 --expect-ref와 다릅니다. 중단합니다.');
const dir = path.resolve(out);
for (let p = dir; ; p = path.dirname(p)) {
  if (existsSync(path.join(p, '.git'))) fail(3, '저장소 안에는 저장하지 않습니다. 저장소 밖 폴더를 지정하세요.');
  if (p === path.dirname(p)) break;
}
if (dir.startsWith(realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..')))) fail(3, '저장소 안에는 저장하지 않습니다.');

// 테이블 → 이 계정들의 행을 고르는 조건
const TABLES = {
  'auth.users': 'id = any($1::uuid[])',
  'auth.identities': 'user_id = any($1::uuid[])',
  'public.profiles': 'id = any($1::uuid[])',
  'public.admin_users': 'user_id = any($1::uuid[])',
  'public.admin_actions': 'actor_id = any($1::uuid[]) or target_user_id = any($1::uuid[])',
  'public.user_sanctions': 'user_id = any($1::uuid[])',
  'public.warning_acknowledgements': 'user_id = any($1::uuid[])',
  'public.terms_consents': 'user_id = any($1::uuid[])',
  'public.wallets': 'id = any($1::uuid[])',
  'public.ledger_entries': 'wallet_id = any($1::uuid[])',
  'public.orders': 'user_id = any($1::uuid[])',
  'public.payment_orders': 'user_id = any($1::uuid[])',
  'public.ai_usage': 'owner_id = any($1::uuid[])',
  'public.byok_keys': 'owner_id = any($1::uuid[])',
  'public.author_subscriptions': 'user_id = any($1::uuid[])',
  'public.kb_nodes': 'owner_id = any($1::uuid[]) and work_id is null',
};

const forbidden = (key) => FORBIDDEN_KEY.test(key) && !TOKEN_COUNT_COLUMNS.has(key);
const dropped = new Set();
/** 중첩된 JSON(identity_data, metadata 등)까지 금지 항목을 뺀다. */
function clean(v, at) {
  if (Array.isArray(v)) return v.map((x) => clean(x, at));
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => { if (forbidden(k)) dropped.add(`${at}.${k}`); return !forbidden(k); }).map(([k, x]) => [k, clean(x, `${at}.${k}`)]));
}
function findForbidden(v) {
  if (Array.isArray(v)) return v.some(findForbidden);
  if (v === null || typeof v !== 'object') return typeof v === 'string' && /^\$(2[aby]|argon2)/.test(v);
  return Object.entries(v).some(([k, x]) => forbidden(k) || findForbidden(x));
}

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 5 });
try {
  const { data, counts } = await sql.begin('isolation level repeatable read read only', async (tx) => {
    await tx`select set_config('statement_timeout', '30s', true)`;
    const d = {}; const c = {};
    for (const [table, where] of Object.entries(TABLES)) {
      const rows = await tx.unsafe(`select to_jsonb(t) as row from ${table} t where ${where}`, [KEEP]);
      d[table] = rows.map((r) => clean(r.row, table));
      c[table] = (await tx.unsafe(`select count(*)::int as n from ${table} t where ${where}`, [KEEP]))[0].n;
    }
    return { data: d, counts: c };
  });
  if (counts['auth.users'] !== KEEP.length || counts['public.profiles'] !== KEEP.length) throw new Error('남길 계정 3개를 모두 찾지 못했습니다.');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `kept-accounts-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify({ exportedAt: new Date().toISOString(), ref: expectRef, counts, excluded: [...dropped].sort(), data }, null, 2), { flag: 'wx', mode: 0o600 });

  // 저장한 파일을 다시 읽어 확인한다.
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  const bad = Object.keys(TABLES).filter((t) => saved.data[t]?.length !== counts[t]);
  if (bad.length) throw new Error(`파일의 행 수가 DB와 다릅니다: ${bad.join(', ')}`);
  if (findForbidden(saved.data)) throw new Error('파일에 금지 항목이 남아 있습니다.');
  console.log(`저장: ${file}`);
  console.table(Object.entries(counts).map(([table, n]) => ({ table, db: n, file: saved.data[table].length })));
  console.log(`뺀 항목:\n  ${saved.excluded.join('\n  ')}`);
  console.log('확인 통과: 표별 행 수 일치, 금지 항목 없음.');
} catch (e) {
  console.error(`실패: ${e.code ?? ''} ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
