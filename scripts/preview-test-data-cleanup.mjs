// A-03: 시험 계정과 모든 작품을 지우면 무엇이 얼마나 지워지는지 "세기만" 한다. 삭제 기능은 없다.
//   node --env-file=<.env 경로> scripts/preview-test-data-cleanup.mjs --expect-ref <프로젝트 ref>
//     [--also-delete <uuid,..>]  시험 도메인이 아닌 계정을 지울 대상에 추가해서 세기
//     [--keep <uuid,..>]         시험 계정이지만 남길 계정 추가
//     [--check-sql <파일>]      삭제 SQL 초안의 조건을 SELECT로만 세어 이 미리보기와 대조(초안은 실행하지 않음)
//     [--json]                   사람이 읽는 표 대신 JSON 출력
// 모든 조회는 READ ONLY 트랜잭션 하나에서 실행한다. 이메일은 DB 밖으로 가져오지 않는다.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import { compareDraft, draftCountQuery, parseCleanupSql } from './lib/cleanup-sql-check.mjs';
import { computeClosure, deleteOrder, keptAccountImpact } from './lib/test-data-closure.mjs';

// 어떤 옵션으로도 지울 대상이 될 수 없는 계정. ded56b8a는 시험 도메인 계정이므로 ID로 제외해야 한다.
const PROTECTED = ['ded56b8a-c145-437d-89f7-7470d40b13e8', '70830afd-f85b-4810-a568-3abb6327ac4a'];
// 2026-12-24 사용자 결정으로 함께 지우는 계정. 앞의 6개는 탈퇴 상태일 때만 지운다.
const WITHDRAWN = [
  '67e73c87-1fe4-4d52-a087-935182e83e24', '01ec300e-d865-4623-a634-40815e520ccd', '6cd131cf-d76e-4740-91a0-d1da9859fbbd',
  '604cf70e-c3a3-4de5-982e-f20ca435c46c', '96ca4087-842a-4979-8630-b7b18aad839a', 'e279a272-c341-46cb-b588-5ec90f9eb71a',
];
const EXTRA = [...WITHDRAWN, '244d2e80-8fe2-4ed1-a4af-3d3b549d6bed'];
const TEST_DOMAIN = 'novelscript.test';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const argv = process.argv.slice(2);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const ids = (name) => (value(name) ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const fail = (code, message) => { console.error(message); process.exit(code); };

const known = new Set(['--expect-ref', '--also-delete', '--keep', '--json', '--check-sql']);
for (const a of argv) if (a.startsWith('--') && !known.has(a)) fail(2, `알 수 없는 인자: ${a}`);
const expectRef = value('--expect-ref');
const requested = ids('--also-delete');
const keep = [...new Set([...PROTECTED, ...ids('--keep')])];
const alsoDelete = [...new Set([...EXTRA.filter((id) => !keep.includes(id)), ...requested])];
if ([...alsoDelete, ...keep].some((id) => !UUID.test(id))) fail(2, 'UUID 형식이 아닌 ID가 있습니다.');
if (requested.some((id) => keep.includes(id))) fail(3, '남길 계정이 --also-delete에 들어 있습니다. 중단합니다.');
const draft = argv.includes('--check-sql') ? parseCleanupSql(readFileSync(value('--check-sql'), 'utf8')) : null;
const url = process.env.SUPABASE_DB_URL;
if (!url || !expectRef) fail(2, 'SUPABASE_DB_URL(--env-file)과 --expect-ref가 필요합니다.');
if (expectRef.length < 8 || !url.includes(expectRef)) fail(3, '접속 대상이 --expect-ref와 다릅니다. 중단합니다.');

const q = (name) => `"${String(name).replaceAll('"', '""')}"`;
const ref = (table) => table.split('.').map(q).join('.');
const short = (id) => id.slice(0, 8);

async function load(sql) {
  const [{ ro }] = await sql`select current_setting('transaction_read_only') as ro`;
  if (ro !== 'on') throw new Error('읽기 전용 트랜잭션이 아닙니다. 중단합니다.');
  await sql`select set_config('statement_timeout', '30s', true)`; // 공유 DB를 오래 붙잡지 않는다

  const fks = (await sql`
    select cn.nspname || '.' || cc.relname as child, pn.nspname || '.' || pc.relname as parent, c.confdeltype::text as action,
      (select json_agg(a.attname order by k.o) from unnest(c.conkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n) as cols,
      (select json_agg(a.attname order by k.o) from unnest(c.confkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n) as ref_cols
    from pg_constraint c
    join pg_class cc on cc.oid = c.conrelid join pg_namespace cn on cn.oid = cc.relnamespace
    join pg_class pc on pc.oid = c.confrelid join pg_namespace pn on pn.oid = pc.relnamespace
    where c.contype = 'f' and cn.nspname = 'public'`).map((r) => ({ child: r.child, parent: r.parent, action: r.action, cols: r.cols, refCols: r.ref_cols }));

  const columns = await sql`
    select n.nspname || '.' || c.relname as tbl, a.attname as col, a.atttypid = 'uuid'::regtype as is_uuid
    from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped`;
  const names = [...new Set(columns.map((c) => c.tbl))].sort();
  const tables = new Map();
  tables.set('auth.users', await sql`
    select id::text as id, lower(split_part(email, '@', 2)) = ${TEST_DOMAIN} as is_test,
      created_at::date::text as created, last_sign_in_at::date::text as last_sign_in from auth.users`);
  for (const table of names) {
    const wanted = new Set(columns.filter((c) => c.tbl === table && c.is_uuid).map((c) => c.col));
    for (const fk of fks) {
      if (fk.child === table) fk.cols.forEach((c) => wanted.add(c));
      if (fk.parent === table) fk.refCols.forEach((c) => wanted.add(c));
    }
    const list = [...wanted].map((c) => `${q(c)}::text as ${q(c)}`);
    tables.set(table, await sql.unsafe(`select ${list.length ? list.join(', ') : 'null as _'} from ${ref(table)}`));
  }
  const uuidCols = columns.filter((c) => c.is_uuid);

  const triggers = await sql`
    select n.nspname || '.' || c.relname as tbl, t.tgname as name, p.proname as fn
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
    where not t.tgisinternal and n.nspname = 'public' and (t.tgtype & 8) = 8 and (t.tgtype & 2) = 2 and t.tgenabled <> 'D' order by 1, 2`;
  const profiles = new Map((await sql`select id::text as id, role, deleted_at is not null as withdrawn from public.profiles`).map((r) => [r.id, r]));
  const balances = new Map((await sql`select id::text as id, balance::text as balance from public.wallets`).map((r) => [r.id, Number(r.balance)]));
  const ledgerSums = new Map((await sql`select wallet_id::text as id, sum(delta)::text as total from public.ledger_entries group by 1`).map((r) => [r.id, Number(r.total)]));
  const admins = new Set((await sql`select user_id::text as id from public.admin_users where revoked_at is null`).map((r) => r.id));
  const publicWorks = new Map((await sql`
    select w.id::text as id, w.owner_id::text as owner from public.works w where w.deleted_at is null
      and exists (select 1 from public.chapters c where c.work_id = w.id and c.is_published and c.deleted_at is null)`).map((r) => [r.id, r.owner]));
  const draftCounts = draft ? (await sql.unsafe(draftCountQuery(draft)))[0].counts : null;
  return { draftCounts, fks, tables, uuidCols, triggers, profiles, balances, ledgerSums, admins, publicWorks };
}

function analyse(d) {
  const users = d.tables.get('auth.users');
  const keepSet = new Set(keep);
  const missing = [...PROTECTED, ...alsoDelete].filter((id) => !users.some((u) => u.id === id));
  const reactivated = WITHDRAWN.filter((id) => alsoDelete.includes(id) && d.profiles.get(id)?.withdrawn === false);
  if (reactivated.length) throw new Error(`탈퇴 상태가 아닌 계정이 있습니다: ${reactivated.map(short).join(', ')}`);
  const targetIdx = new Set();
  users.forEach((u, i) => { if (!keepSet.has(u.id) && (u.is_test === true || alsoDelete.includes(u.id))) targetIdx.add(i); });
  const targetIds = new Set([...targetIdx].map((i) => users[i].id));
  const kept = users.filter((u) => !targetIds.has(u.id));

  const { deleted, cleared } = computeClosure(d.tables, d.fks, [
    { table: 'auth.users', rows: targetIdx },
    { table: 'public.works', rows: new Set(d.tables.get('public.works').keys()) }, // 2026-12-24 결정: 작품은 남길 계정 것도 모두 지운다
  ]);
  const accountTables = ['auth.users', 'public.profiles', 'public.wallets'];
  // 안전 확인: 남길 계정의 계정·프로필·지갑 행은 하나도 지워지면 안 된다.
  const keptIds = kept.map((u) => u.id);
  for (const t of accountTables) for (const i of deleted.get(t) ?? []) {
    if (!targetIds.has(d.tables.get(t)[i].id)) throw new Error(`남길 계정의 ${t} 행이 지울 대상에 들어갔습니다. 중단합니다.`);
  }

  const delIds = new Set();
  for (const [t, rows] of deleted) for (const i of rows) { const id = d.tables.get(t)[i].id; if (id) delIds.add(id); }
  const fkCols = new Set(d.fks.flatMap((fk) => fk.cols.map((c) => `${fk.child}.${c}`)));
  const dangling = [];
  for (const { tbl, col } of d.uuidCols) {
    if (col === 'id' || fkCols.has(`${tbl}.${col}`)) continue;
    const n = d.tables.get(tbl).filter((row, i) => row[col] && delIds.has(row[col]) && !deleted.get(tbl)?.has(i)).length;
    if (n) dangling.push({ column: `${tbl}.${col}`, rows: n });
  }

  // 항목이 모두 지워져 빈 껍데기로 남는 주문
  const items = d.tables.get('public.order_items');
  const ordersWithItems = new Set(items.map((r) => r.order_id));
  const ordersLeft = new Set(items.filter((_, i) => !deleted.get('public.order_items')?.has(i)).map((r) => r.order_id));
  const emptyOrders = d.tables.get('public.orders')
    .filter((r, i) => !deleted.get('public.orders')?.has(i) && ordersWithItems.has(r.id) && !ordersLeft.has(r.id)).length;

  const works = d.tables.get('public.works');
  const delWorks = new Set([...(deleted.get('public.works') ?? [])].map((i) => works[i].id));
  const count = (table, owner, id) => d.tables.get(table).filter((r) => r[owner] === id).length;
  const affected = [...deleted.keys()].filter((t) => t.startsWith('public.'));
  let walletDeleted = 0; let walletKept = 0;
  for (const [id, b] of d.balances) { if (targetIds.has(id)) walletDeleted += b; else walletKept += b; }
  return {
    accounts: { total: users.length, test: users.filter((u) => u.is_test === true).length, target: targetIdx.size, kept: kept.length, missing: missing.map(short) },
    keptAccounts: kept.map((u) => ({
      id: short(u.id), protected: PROTECTED.includes(u.id), testDomain: u.is_test === true, admin: d.admins.has(u.id),
      role: d.profiles.get(u.id)?.role ?? null, withdrawn: d.profiles.get(u.id)?.withdrawn ?? null, created: u.created, lastSignIn: u.last_sign_in,
      works: count('public.works', 'owner_id', u.id), publicWorks: [...d.publicWorks.values()].filter((o) => o === u.id).length,
      ledger: count('public.ledger_entries', 'wallet_id', u.id), balance: d.balances.get(u.id) ?? null,
      ledgerSum: d.ledgerSums.get(u.id) ?? 0,
    })),
    tables: [...d.tables].map(([table, rows]) => ({ table, total: rows.length, delete: deleted.get(table)?.size ?? 0 })).filter((t) => t.total > 0),
    cleared: [...cleared].map(([column, rows]) => ({ column, rows: rows.size })),
    keptAccountImpact: keptAccountImpact(d.tables, d.fks, deleted, keptIds, accountTables).map((h) => ({ ...h, accounts: h.accounts.map((a) => ({ ...a, id: short(a.id) })) })),
    dangling,
    emptyOrders,
    wallets: { deleted: walletDeleted, kept: walletKept },
    publicWorks: { total: d.publicWorks.size, left: [...d.publicWorks.keys()].filter((id) => !delWorks.has(id)).length },
    deleteOrder: deleteOrder(affected, d.fks),
    blockingTriggers: d.triggers.filter((t) => deleted.has(t.tbl)).map((t) => ({ table: t.tbl, trigger: t.name, fn: t.fn })),
  };
}

function print(r) {
  const n = (x) => Number(x).toLocaleString('en-US');
  console.log(`[읽기 전용 미리보기] 삭제한 것은 없습니다. 대상 ref: ${expectRef.slice(0, 8)}…`);
  console.log(`\n계정 ${n(r.accounts.total)}개 중 시험 도메인 ${n(r.accounts.test)}개 → 지울 대상 ${n(r.accounts.target)}개, 남김 ${n(r.accounts.kept)}개`);
  if (r.accounts.missing.length) console.log(`! DB에 없는 계정 ID: ${r.accounts.missing.join(', ')}`);
  console.log(`지갑 잔액 합계: 지움 ${n(r.wallets.deleted)} / 남음 ${n(r.wallets.kept)}`);
  console.log(`공개 작품(발행 회차 있음): ${n(r.publicWorks.total)}개 → ${n(r.publicWorks.left)}개`);
  console.log('\n남는 계정');
  console.table(r.keptAccounts);
  console.log('테이블별 행 수');
  console.table(r.tables.map((t) => ({ ...t, left: t.total - t.delete })));
  console.log('남길 계정의 기록 중 함께 지워지는 것(작품이나 지울 계정을 가리키는 기록)');
  if (r.keptAccountImpact.length) for (const h of r.keptAccountImpact) console.log(`  ${h.column}: ${h.accounts.map((a) => `${a.id} ${a.rows}건`).join(', ')}`);
  else console.log('  없음');
  console.log('참조만 비워지는 곳(행은 남음)');
  console.log(r.cleared.length ? r.cleared.map((c) => `  ${c.column}: ${c.rows}건`).join('\n') : '  없음');
  console.log('외래 키는 없지만 지워질 ID를 가리키는 남는 행');
  console.log(r.dangling.length ? r.dangling.map((c) => `  ${c.column}: ${c.rows}건`).join('\n') : '  없음');
  console.log(`구매 항목이 모두 지워져 빈 채로 남는 주문: ${r.emptyOrders}건`);
  console.log('\n삭제 순서(자식 먼저, [ ]는 서로 물려 있어 한 문장으로 지워야 하는 묶음)');
  console.log(`  ${r.deleteOrder.map((g) => (g.length > 1 ? `[${g.join(' + ')}]` : g[0]).replaceAll('public.', '')).join(' → ')}`);
  console.log('\n삭제 전에 확인할 BEFORE DELETE 트리거');
  for (const t of r.blockingTriggers) console.log(`  ${t.table.replace('public.', '')}: ${t.trigger} (${t.fn})`);
}

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 5 });
try {
  const data = await sql.begin('isolation level repeatable read read only', load);
  const report = analyse(data);
  if (draft) {
    const problems = compareDraft(draft, data.draftCounts, report.tables);
    console.log(problems.length ? `초안과 미리보기가 다릅니다:\n  ${problems.join('\n  ')}` : `초안 대조 통과: 삭제 문 ${draft.deletes.length}개의 조건과 예상 개수가 미리보기와 모두 같습니다(SELECT로만 확인).`);
    if (problems.length) process.exitCode = 1;
  } else if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2)); else print(report);
  if (report.accounts.missing.length) process.exitCode = 1;
} catch (e) {
  console.error(`실패: ${e.code ?? ''} ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
