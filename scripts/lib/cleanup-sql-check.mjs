// 삭제 SQL 초안을 실행하지 않고 검사한다. 초안에서 대상 집합과 delete 조건만 뽑아 SELECT count로 바꾼다.

export function parseCleanupSql(text) {
  const sql = text.replace(/\r\n/g, '\n').replace(/--[^\n]*/g, '');
  const targets = [...sql.matchAll(/create temp table (t_\w+) on commit drop as\n([\s\S]*?);/g)].map((m) => ({ name: m[1], select: m[2].trim() }));
  const deletes = [...sql.matchAll(/delete from ((?:public|auth)\.\w+) where (.+?);?$/gm)].map((m) => ({ table: m[1], where: m[2] }));
  const block = sql.match(/insert into cleanup_expected \(tbl, n\) values\n([\s\S]*?);/)?.[1] ?? '';
  const expected = new Map([...block.matchAll(/\('([\w.]+)', (\d+)\)/g)].map((m) => [m[1], Number(m[2])]));
  if ((sql.match(/delete from/g) ?? []).length !== deletes.length) throw new Error('읽지 못한 delete 문이 있습니다. 한 줄에 하나씩 써야 합니다.');
  if (!targets.length || !deletes.length || !expected.size) throw new Error('초안에서 대상·삭제·예상 개수를 찾지 못했습니다.');
  for (const { select } of targets) if (!/^(select|with recursive)\b/.test(select)) throw new Error('대상 집합은 SELECT여야 합니다.');
  const all = [...targets.map((t) => t.select), ...deletes.map((d) => d.where)].join('\n');
  if (/;|\b(insert|update|delete|truncate|alter|drop|create|grant|perform|call)\b/i.test(all)) throw new Error('대상 집합이나 조건에 쓰기 문장이 섞여 있습니다.');
  return { targets, deletes, expected };
}

export function draftCountQuery({ targets, deletes }) {
  const ctes = targets.map((t) => `${t.name} as (\n${t.select}\n)`).join(',\n');
  const counts = deletes.map((d) => `'${d.table}', (select count(*)::int from ${d.table} where ${d.where})`).join(',\n');
  return `with ${ctes}\nselect json_build_object(${counts}) as counts`;
}

/** 미리보기(외래 키를 따라간 결과)와 초안의 조건·예상 개수가 셋 다 같은지 본다. */
export function compareDraft({ deletes, expected }, counts, tables) {
  const preview = new Map(tables.filter((t) => t.delete > 0).map((t) => [t.table, t.delete]));
  const inDraft = new Set(deletes.map((d) => d.table));
  const problems = [];
  for (const table of [...new Set([...preview.keys(), ...inDraft, ...expected.keys()])].sort()) {
    const p = preview.get(table) ?? 0;
    const c = counts[table] ?? 0;
    const e = expected.get(table) ?? 0;
    if (p > 0 && !inDraft.has(table)) problems.push(`${table}: 초안에 delete 문 없음(미리보기 ${p})`);
    if (p !== c || p !== e) problems.push(`${table}: 미리보기 ${p}, 초안 조건 ${c}, 초안 예상 ${e}`);
  }
  return problems;
}
