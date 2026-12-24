import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareDraft, draftCountQuery, parseCleanupSql, rehearsalProblems } from '../../scripts/lib/cleanup-sql-check.mjs';
import { computeClosure, deleteOrder, keptAccountImpact } from '../../scripts/lib/test-data-closure.mjs';

const SCRIPT = path.join(process.cwd(), 'scripts', 'preview-test-data-cleanup.mjs');
const fk = (child: string, col: string, parent: string, action = 'a') => ({ child, cols: [col], parent, refCols: ['id'], action });

const tables = new Map<string, Record<string, string | null>[]>([
  ['users', [{ id: 'test' }, { id: 'kept' }]],
  ['works', [{ id: 'w1', owner: 'test' }, { id: 'w2', owner: 'kept' }]],
  ['nodes', [{ id: 'n1', work: 'w1', parent: null }, { id: 'n2', work: null, parent: 'n1' }, { id: 'n3', work: 'w2', parent: null }]],
  ['likes', [{ id: 'l1', user: 'kept', work: 'w1' }, { id: 'l2', user: 'kept', work: 'w2' }]],
  ['notes', [{ id: 'm1', work: 'w1', user: 'kept' }, { id: 'm2', work: 'w1', user: 'test' }]],
]);
const fks = [
  fk('works', 'owner', 'users'), fk('nodes', 'work', 'works'), fk('nodes', 'parent', 'nodes'),
  fk('likes', 'user', 'users'), fk('likes', 'work', 'works'), fk('notes', 'work', 'works', 'n'), fk('notes', 'user', 'users', 'c'),
];

describe('A-03 시험 데이터 미리보기', () => {
  const { deleted, cleared } = computeClosure(tables, fks, [{ table: 'users', rows: new Set([0]) }]);

  it('외래 키를 따라 함께 지워질 행만 모은다', () => {
    expect([...deleted].map(([t, r]) => [t, [...r].sort()])).toEqual(expect.arrayContaining([
      ['users', [0]], ['works', [0]], ['nodes', [0, 1]], ['likes', [0]], ['notes', [1]],
    ]));
    expect(deleted.size).toBe(5);
  });

  it('SET NULL 참조는 삭제로 세지 않고, 어차피 지워질 행은 뺀다', () => {
    expect([...cleared].map(([c, r]) => [c, [...r]])).toEqual([['notes.work', [0]]]);
  });

  it('남길 계정의 기록이 딸려 지워지는 곳을 알려 준다', () => {
    expect(keptAccountImpact(tables, fks, deleted, ['kept'], ['users'])).toEqual([{ column: 'likes.user', accounts: [{ id: 'kept', rows: 1 }] }]);
  });

  it('일부만 null인 복합 키는 참조로 보지 않는다', () => {
    const t = new Map([['p', [{ id: '1', w: 'a' }]], ['c', [{ p: '1', w: null }, { p: '1', w: 'a' }]]]);
    const r = computeClosure(t, [{ child: 'c', cols: ['p', 'w'], parent: 'p', refCols: ['id', 'w'], action: 'a' }], [{ table: 'p', rows: new Set([0]) }]);
    expect([...(r.deleted.get('c') ?? [])]).toEqual([1]);
  });

  it('자식을 먼저 두고, 서로 물린 테이블은 한 묶음으로 낸다', () => {
    const order = deleteOrder(['a', 'b', 'c', 'd'], [fk('b', 'x', 'a'), fk('c', 'x', 'b'), fk('b', 'y', 'c'), fk('d', 'x', 'c')]);
    expect(order).toEqual([['d'], ['b', 'c'], ['a']]);
  });

  it('보호 계정을 지울 대상으로 넘기거나 ref가 다르면 접속 전에 거부한다', () => {
    const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8', env: { ...process.env, SUPABASE_DB_URL: 'postgres://u:p@127.0.0.1:1/refrefref' },
    });
    for (const id of ['ded56b8a-c145-437d-89f7-7470d40b13e8', '70830afd-f85b-4810-a568-3abb6327ac4a']) {
      const r = run('--expect-ref', 'refrefref', '--also-delete', id);
      expect(r.status).toBe(3);
      expect(r.stderr).toContain('남길 계정');
    }
    expect(run('--expect-ref', 'otherrefx').status).toBe(3);
    expect(run('--execute').status).toBe(2);
  });

  it('삭제 초안은 되돌리기가 기본이고, 계정 파일 확인 전에는 멈추며, 끈 트리거를 모두 다시 켠다', () => {
    const sql = readFileSync(path.join(process.cwd(), 'scripts', 'cleanup-test-data.draft.sql'), 'utf8').replace(/\r\n/g, '\n');
    const code = sql.replace(/--[^\n]*/g, '').trim();
    expect(code.startsWith('begin isolation level repeatable read;')).toBe(true);
    expect(code.endsWith('rollback;')).toBe(true);
    expect(code).not.toMatch(/\bcommit\s*;/);
    expect(code.indexOf('cleanup.export_confirmed')).toBeLessThan(code.indexOf('create temp table'));
    const names = (verb: string) => [...code.matchAll(new RegExp(`alter table (\\S+) ${verb} trigger (\\w+);`, 'g'))].map((m) => `${m[1]}.${m[2]}`);
    expect(names('disable').length).toBeGreaterThan(0);
    expect(names('enable')).toEqual(names('disable'));
    expect(code).not.toMatch(/session_replication_role|disable trigger (all|user);|truncate|cascade/i);
    const draft = parseCleanupSql(sql);
    expect(draft.targets[0].select).toMatch(/not in \('ded56b8a-[^']+', '70830afd-[^']+'\)/);
    // 스크립트의 추가 대상과 초안의 추가 대상이 같다.
    const extra = readFileSync(SCRIPT, 'utf8').match(/const WITHDRAWN[\s\S]*?const TEST_DOMAIN/)?.[0] ?? '';
    const uuids = (t: string) => [...new Set(t.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g))].sort();
    expect(uuids(draft.targets[0].select.split('not in')[0])).toEqual(uuids(extra));
    expect(uuids(extra)).toHaveLength(7);
  });

  it('연습 실행기는 commit이 있거나 rollback으로 끝나지 않는 초안을 거부한다', () => {
    const sql = readFileSync(path.join(process.cwd(), 'scripts', 'cleanup-test-data.draft.sql'), 'utf8');
    expect(rehearsalProblems(sql)).toEqual([]);
    expect(rehearsalProblems(sql.replace(/rollback;\s*$/, 'commit;'))).toEqual(expect.arrayContaining(['commit이 있음', 'rollback으로 끝나지 않음']));
    expect(rehearsalProblems(sql.replace('-- 6.', 'commit;\n-- 6.'))).toContain('commit이 있음');
    expect(rehearsalProblems(sql.replace('-- 6.', "select net.http_post('x');\n-- 6."))).toContain('트랜잭션 밖에 효과가 남을 수 있는 호출이 있음');
  });

  it('계정 저장 스크립트는 저장소 안에 쓰지 않고 읽기 전용 트랜잭션만 쓴다', () => {
    const file = path.join(process.cwd(), 'scripts', 'export-kept-accounts.mjs');
    const r = spawnSync(process.execPath, [file, '--expect-ref', 'refrefref', '--out', path.join(process.cwd(), 'tmp-export')], {
      encoding: 'utf8', env: { ...process.env, SUPABASE_DB_URL: 'postgres://u:p@127.0.0.1:1/refrefref' },
    });
    expect(r.status).toBe(3);
    expect(readFileSync(file, 'utf8')).toContain("sql.begin('isolation level repeatable read read only'");
  });

  it('초안 대조 쿼리는 SELECT뿐이고, 개수가 어긋나면 알려 준다', () => {
    const draft = parseCleanupSql("create temp table t_users on commit drop as\nselect id from auth.users;\ninsert into cleanup_expected (tbl, n) values\n  ('public.works', 2);\ndelete from public.works where owner_id in (select id from t_users);\n");
    expect(draftCountQuery(draft)).toMatch(/^with t_users as[\s\S]*select json_build_object/);
    expect(draftCountQuery(draft)).not.toMatch(/delete/);
    expect(compareDraft(draft, { 'public.works': 2 }, [{ table: 'public.works', delete: 2 }])).toEqual([]);
    expect(compareDraft(draft, { 'public.works': 3 }, [{ table: 'public.works', delete: 2 }, { table: 'public.chapters', delete: 1 }])).toHaveLength(3);
  });

  it('읽기 전용 트랜잭션만 쓰고 쓰기 문장과 이메일 출력이 없다', () => {
    const source = readFileSync(SCRIPT, 'utf8');
    expect(source).toContain("sql.begin('isolation level repeatable read read only', load)");
    const queries = [...source.matchAll(/sql(?:\.unsafe\()?`([\s\S]*?)`/g)].map((m) => m[1]);
    expect(queries.length).toBeGreaterThan(5);
    for (const text of queries) expect(text.trim()).toMatch(/^select/i);
    expect(source).not.toMatch(/\b(delete from|insert into|update public|truncate|alter table)\b/i);
    expect(source).not.toMatch(/select[^`]*\bemail as\b/i);
  });
});
