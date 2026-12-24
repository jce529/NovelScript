// A-03: 삭제 SQL 초안을 "되돌리기로 끝나는 상태"로 한 번 돌려 보고, 전후가 같은지 확인한다. 실제 삭제 기능은 없다.
//   node --env-file=<.env 경로> scripts/rehearse-test-data-cleanup.mjs --expect-ref <ref> --export-file <계정 파일> --rehearse
// --rehearse가 없으면 접속하지 않고 초안만 검사한다. 초안에 commit이 있으면 어떤 경우에도 거부한다.
import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rehearsalProblems } from './lib/cleanup-sql-check.mjs';

const DRAFT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cleanup-test-data.draft.sql');
const argv = process.argv.slice(2);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const fail = (code, message) => { console.error(message); process.exit(code); };

const draft = readFileSync(DRAFT, 'utf8').replace(/\r\n/g, '\n');
const problems = rehearsalProblems(draft);
if (problems.length) fail(3, `연습할 수 없는 초안입니다:\n  ${problems.join('\n  ')}`);
if (!argv.includes('--rehearse')) { console.log('초안 검사 통과(commit 없음, rollback으로 끝남). 접속하지 않았습니다.'); process.exit(0); }

const expectRef = value('--expect-ref');
const exportFile = value('--export-file');
const url = process.env.SUPABASE_DB_URL;
if (!url || !expectRef || !exportFile) fail(2, 'SUPABASE_DB_URL(--env-file), --expect-ref, --export-file이 필요합니다.');
if (expectRef.length < 8 || !url.includes(expectRef)) fail(3, '접속 대상이 --expect-ref와 다릅니다. 중단합니다.');
const saved = JSON.parse(readFileSync(exportFile, 'utf8'));
if (saved.ref !== expectRef || saved.data?.['auth.users']?.length !== 3
  || Object.entries(saved.counts).some(([t, n]) => saved.data[t]?.length !== n)) fail(3, '계정 파일이 이 DB의 것이 아니거나 행 수가 맞지 않습니다.');

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 0, onnotice: (n) => { if (n.severity === 'NOTICE' || n.severity === 'WARNING') console.log(`  ${n.message}`); } });

/** 표별 행 수, 지갑·원장 합계, 트리거·인덱스 상태. 읽기 전용. */
const snapshot = () => sql.begin('isolation level repeatable read read only', async (tx) => {
  await tx`select set_config('statement_timeout', '30s', true)`;
  const names = (await tx`select 'public.' || quote_ident(tablename) as t from pg_tables where schemaname = 'public' union all select 'auth.users' union all select 'auth.identities' order by 1`).map((r) => r.t);
  const counts = {};
  for (const t of names) counts[t] = (await tx.unsafe(`select count(*)::int as n from ${t}`))[0].n;
  const [sums] = await tx`select (select sum(balance)::text from public.wallets) as wallet_sum, (select sum(delta)::text from public.ledger_entries) as ledger_sum,
    (select md5(string_agg(id::text || ':' || balance::text, ',' order by id)) from public.wallets) as wallet_hash`;
  const triggers = await tx`select c.relname || '.' || t.tgname as name, t.tgenabled::text as state from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where not t.tgisinternal and c.relnamespace = 'public'::regnamespace order by 1`;
  const indexes = (await tx`select indexname as name from pg_indexes where schemaname = 'public' order by 1`).map((r) => r.name);
  return { counts, sums, triggers: triggers.map((t) => `${t.name}=${t.state}`), indexes };
});

try {
  const risky = await sql`select extname from pg_extension where extname in ('pg_net', 'http', 'pg_cron', 'dblink', 'postgres_fdw')`;
  if (risky.length) throw new Error(`트랜잭션 밖에 효과를 남길 수 있는 확장이 있습니다: ${risky.map((r) => r.extname).join(', ')}`);
  const before = await snapshot();
  console.log(`연습 시작. 초안 sha256 ${createHash('sha256').update(draft).digest('hex').slice(0, 12)}, 계정 ${before.counts['auth.users']}, 작품 ${before.counts['public.works']}`);
  const t0 = Date.now();
  let error = null;
  try { await sql.unsafe(`set cleanup.export_confirmed = 'yes';\n${draft}`); } catch (e) { error = e; }
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  if (error) await sql.unsafe('rollback').catch(() => {});
  const after = await snapshot();
  const same = JSON.stringify(before) === JSON.stringify(after);
  console.log(`걸린 시간 ${seconds}초`);
  console.log(`전후 대조: ${same ? '모두 같음' : '다름'} (표 ${Object.keys(after.counts).length}개, 지갑 합계 ${after.sums.wallet_sum}, 원장 합계 ${after.sums.ledger_sum}, 꺼진 트리거 ${after.triggers.filter((t) => t.endsWith('=D')).length}개)`);
  if (!same) for (const t of Object.keys(before.counts)) if (before.counts[t] !== after.counts[t]) console.log(`  ${t}: ${before.counts[t]} -> ${after.counts[t]}`);
  if (error) throw new Error(`초안 실행 오류(되돌려짐): ${error.code ?? ''} ${error.message}`);
  if (!same) throw new Error('연습 전후가 다릅니다. 다른 세션의 변경인지 확인하세요.');
  console.log('연습 통과. 지운 것은 없습니다.');
} catch (e) {
  console.error(`실패: ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
