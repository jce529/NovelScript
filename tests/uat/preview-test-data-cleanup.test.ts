import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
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
  const { deleted, cleared } = computeClosure(tables, fks, { table: 'users', rows: new Set([0]) });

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
    const r = computeClosure(t, [{ child: 'c', cols: ['p', 'w'], parent: 'p', refCols: ['id', 'w'], action: 'a' }], { table: 'p', rows: new Set([0]) });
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
