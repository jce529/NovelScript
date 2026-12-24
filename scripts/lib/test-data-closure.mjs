// A-03 시험 데이터 정리: "이 계정들을 지우면 무엇이 함께 지워지는가"를 메모리에서 계산하는 순수 함수.
// DB에 접속하지 않는다. 테이블 이름을 하드코딩하지 않고 외래 키 목록만 따라간다.

const keyOf = (row, cols) => {
  const parts = cols.map((c) => row[c]);
  return parts.some((v) => v === null || v === undefined) ? null : JSON.stringify(parts); // MATCH SIMPLE
};

// tables: 테이블 이름 → 행 배열(행은 컬럼 → 문자열|null)
// fks: child, cols, parent, refCols, action 목록. action a|r|c = 함께 삭제, n|d = 참조만 비움
// roots: 시작점 목록(테이블과 행 번호 집합)
// 반환: deleted(테이블 → 행 번호 집합), cleared("테이블.컬럼" → 행 번호 집합)
export function computeClosure(tables, fks, roots) {
  const deleted = new Map(roots.map((r) => [r.table, new Set(r.rows)]));
  const cleared = new Map();
  const byParent = new Map();
  for (const fk of fks) {
    if (!tables.has(fk.child) || !tables.has(fk.parent)) continue;
    const index = new Map();
    tables.get(fk.child).forEach((row, i) => {
      const k = keyOf(row, fk.cols);
      if (k === null) return;
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(i);
    });
    if (!byParent.has(fk.parent)) byParent.set(fk.parent, []);
    byParent.get(fk.parent).push({ ...fk, index });
  }
  const queue = roots.flatMap((r) => [...r.rows].map((i) => [r.table, i]));
  while (queue.length) {
    const [table, i] = queue.pop();
    const row = tables.get(table)[i];
    for (const fk of byParent.get(table) ?? []) {
      const k = keyOf(row, fk.refCols);
      if (k === null) continue;
      for (const child of fk.index.get(k) ?? []) {
        if (fk.action === 'n' || fk.action === 'd') {
          const name = `${fk.child}.${fk.cols.join('+')}`;
          if (!cleared.has(name)) cleared.set(name, { table: fk.child, rows: new Set() });
          cleared.get(name).rows.add(child);
          continue;
        }
        if (!deleted.has(fk.child)) deleted.set(fk.child, new Set());
        const set = deleted.get(fk.child);
        if (!set.has(child)) { set.add(child); queue.push([fk.child, child]); }
      }
    }
  }
  // 결국 삭제되는 행은 "참조만 비움"에서 뺀다.
  const onlyCleared = new Map();
  for (const [name, { table, rows }] of cleared) {
    const left = new Set([...rows].filter((i) => !deleted.get(table)?.has(i)));
    if (left.size) onlyCleared.set(name, left);
  }
  return { deleted, cleared: onlyCleared };
}

/** 자식 먼저 지우는 순서. 서로 물고 있는 테이블은 한 묶음(배열)으로 돌려준다. */
export function deleteOrder(names, fks) {
  const set = new Set(names);
  const parents = new Map([...set].map((n) => [n, new Set()]));
  for (const { child, parent } of fks) if (child !== parent && set.has(child) && set.has(parent)) parents.get(child).add(parent);
  // Tarjan: 부모 쪽 묶음이 먼저 나오므로 마지막에 뒤집는다.
  const state = new Map();
  const stack = [];
  const groups = [];
  let counter = 0;
  const visit = (n) => {
    const s = { index: counter, low: counter, on: true };
    counter += 1;
    state.set(n, s);
    stack.push(n);
    for (const p of parents.get(n)) {
      if (!state.has(p)) { visit(p); s.low = Math.min(s.low, state.get(p).low); }
      else if (state.get(p).on) s.low = Math.min(s.low, state.get(p).index);
    }
    if (s.low !== s.index) return;
    const group = [];
    let top;
    do { top = stack.pop(); state.get(top).on = false; group.push(top); } while (top !== n);
    groups.push(group.sort());
  };
  [...set].sort().forEach((n) => { if (!state.has(n)) visit(n); });
  return groups.reverse();
}

/** 지워지는 행 중 남길 계정을 가리키는 것 = 남길 계정의 기록이 딸려 지워지는 곳. */
export function keptAccountImpact(tables, fks, deleted, keptIds, accountTables) {
  const kept = new Set(keptIds);
  const hits = new Map();
  for (const fk of fks) {
    if (!accountTables.includes(fk.parent) || fk.cols.length !== 1) continue;
    for (const i of deleted.get(fk.child) ?? []) {
      const id = tables.get(fk.child)[i][fk.cols[0]];
      if (!kept.has(id)) continue;
      const name = `${fk.child}.${fk.cols[0]}`;
      if (!hits.has(name)) hits.set(name, new Map());
      const m = hits.get(name);
      if (!m.has(id)) m.set(id, new Set());
      m.get(id).add(i);
    }
  }
  return [...hits].map(([column, m]) => ({ column, accounts: [...m].map(([id, rows]) => ({ id, rows: rows.size })) }))
    .sort((a, b) => a.column.localeCompare(b.column));
}
