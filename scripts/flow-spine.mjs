#!/usr/bin/env node
// 진입 함수 하나에서 시작하는 호출 흐름을 "줄기 + 곁가지"로 뽑고, 중복 의심 지점을 표시한다.
// 입력: graphify-out/graph.json (호출 관계) + 소스 파일 스캔 (Supabase 테이블·RPC 접근)
// 출력: graphify-out/flow-spine.json
// 사용: node scripts/flow-spine.mjs   (graphify update . 이후에 다시 돌린다)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const graph = JSON.parse(readFileSync(join(ROOT, 'graphify-out/graph.json'), 'utf8'));

// 보고 싶은 흐름. id는 graph.json 노드 id. label 부분 일치로도 찾는다.
const FLOWS = [
  { key: 'ai', name: 'AI 생성', entry: 'app_studio_workid_chapters_chapterid_actions_chataction' },
  { key: 'purchase', name: '유료 회차 구매', entry: 'app_works_workid_chapters_chapterid_actions_purchasechapteraction' },
  { key: 'toss', name: '토스 결제 웹훅', entry: 'app_api_payments_toss_webhook_route_post' },
  { key: 'mcp', name: 'MCP 요청', entry: { file: 'app/mcp/route.ts', label: /^(POST|handler|handle)/ } },
];

const MAX_BRANCH_DEPTH = 3;
const SPINE_EXPAND_MIN = 4; // 이 이상 하위 호출을 가진 가장 무거운 호출은 줄기에 펼친다

const isAppCode = (f) => f && /^(app|lib|components|hooks|middleware|proxy)/.test(f) && !/(^|\/)tests?\//.test(f) && !/\.test\./.test(f);
const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
const lineOf = (loc) => Number(String(loc ?? '').replace(/^L/, '')) || 0;

// 호출 인접 리스트 (호출 줄 순서 유지)
const callees = new Map();
for (const l of graph.links) {
  if (l.relation !== 'calls' && l.relation !== 'indirect_call') continue;
  const t = nodes.get(l.target);
  if (!t || !isAppCode(t.source_file)) continue;
  if (!callees.has(l.source)) callees.set(l.source, []);
  const arr = callees.get(l.source);
  if (!arr.some((c) => c.id === l.target)) arr.push({ id: l.target, line: lineOf(l.source_location) });
}
for (const arr of callees.values()) arr.sort((a, b) => a.line - b.line);
const kids = (id) => (callees.get(id) ?? []).map((c) => c.id);

// 배관 성격의 공통 함수는 곁가지로 그리지 않는다 (모든 흐름에 다 붙어서 잡음이 됨)
const PLUMBING = /^(createClient|createAdminClient|cn|redirect|notFound|revalidatePath|getUser)\(\)$/;
const isPlumbing = (id) => PLUMBING.test(nodes.get(id)?.label ?? '');

function reachSize(id, seen = new Set()) {
  if (seen.has(id)) return 0;
  seen.add(id);
  let n = 1;
  for (const k of kids(id)) n += reachSize(k, seen);
  return n;
}

// ---- 소스 스캔: 함수별 테이블·RPC 접근 ----
const callablesByFile = new Map();
for (const n of graph.nodes) {
  if (!n._callable || !isAppCode(n.source_file)) continue;
  if (!callablesByFile.has(n.source_file)) callablesByFile.set(n.source_file, []);
  callablesByFile.get(n.source_file).push({ id: n.id, line: lineOf(n.source_location) });
}
for (const arr of callablesByFile.values()) arr.sort((a, b) => a.line - b.line);

const dataTouches = new Map(); // fnId -> [{kind, name, op, line}]
const touchIndex = new Map(); // "table:wallets:select" -> Set(fnId)
const ACCESS = /\.(from|rpc)\(\s*['"`]([\w.]+)['"`]/g;
for (const [file, fns] of callablesByFile) {
  const p = join(ROOT, file);
  if (!existsSync(p)) continue;
  const src = readFileSync(p, 'utf8');
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1);
  const lineAt = (idx) => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lineStarts[m] <= idx) lo = m; else hi = m - 1; } return lo + 1; };
  let m;
  while ((m = ACCESS.exec(src))) {
    if (m[1] === 'from' && /storage\s*$/.test(src.slice(Math.max(0, m.index - 12), m.index))) continue;
    const line = lineAt(m.index);
    let owner = null;
    for (const f of fns) if (f.line <= line) owner = f; else break;
    if (!owner) continue;
    let op = 'call';
    if (m[1] === 'from') {
      const tail = src.slice(m.index, m.index + 240);
      op = (tail.match(/\.(select|insert|update|upsert|delete)\(/) ?? [])[1] ?? 'select';
    }
    const kind = m[1] === 'rpc' ? 'rpc' : 'table';
    const t = { kind, name: m[2], op, line };
    if (!dataTouches.has(owner.id)) dataTouches.set(owner.id, []);
    dataTouches.get(owner.id).push(t);
    const key = `${kind}:${m[2]}:${op}`;
    if (!touchIndex.has(key)) touchIndex.set(key, new Set());
    touchIndex.get(key).add(owner.id);
  }
}

// 이름이 같은(또는 거의 같은) 함수가 여러 파일에 정의된 경우
const norm = (label) => label.replace(/\(\)$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const byName = new Map();
for (const n of graph.nodes) {
  if (!n._callable || !isAppCode(n.source_file)) continue;
  const k = norm(n.label);
  if (k.length < 6) continue;
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k).push(n.id);
}
const sameNameElsewhere = (id) => {
  const n = nodes.get(id);
  const all = byName.get(norm(n.label)) ?? [];
  return all.filter((o) => o !== id && nodes.get(o).source_file !== n.source_file);
};

const short = (id) => {
  const n = nodes.get(id);
  return { id, label: n.label, file: n.source_file, line: lineOf(n.source_location) };
};

function resolveEntry(entry) {
  if (typeof entry === 'string') return nodes.has(entry) ? entry : null;
  const hit = graph.nodes.find((n) => n.source_file === entry.file && n._callable && entry.label.test(n.label));
  return hit?.id ?? null;
}

function buildFlow(flow) {
  const entry = resolveEntry(flow.entry);
  if (!entry) return { ...flow, missing: true };

  // 줄기: 진입 함수의 호출을 순서대로 늘어놓고, 가장 무거운 호출은 그 자리에서 펼친다
  const spine = [];
  const onSpine = new Set();
  const claimed = new Set(); // 바깥 함수가 직접 부르는 호출은 바깥 단계로 남긴다
  const expand = (id, depth) => {
    spine.push({ ...short(id), depth });
    onSpine.add(id);
    const ks = kids(id).filter((k) => !isPlumbing(k) && !onSpine.has(k) && !claimed.has(k));
    ks.forEach((k) => claimed.add(k));
    let heavy = null, best = 0;
    for (const k of ks) { const s = reachSize(k); if (s > best) { best = s; heavy = k; } }
    for (const k of ks) {
      if (onSpine.has(k)) continue;
      if (k === heavy && best >= SPINE_EXPAND_MIN && depth < 3) expand(k, depth + 1);
      else if (depth === 0 || (depth >= 1 && spine.length < 40)) { spine.push({ ...short(k), depth: depth + 1 }); onSpine.add(k); }
    }
  };
  expand(entry, 0);

  // 곁가지: 줄기 노드에서 뻗는 나머지 호출 (깊이 제한)
  const branches = [];
  const inFlow = new Set(onSpine);
  const walk = (id, parent, depth) => {
    for (const k of kids(id)) {
      if (isPlumbing(k) || onSpine.has(k) || depth > MAX_BRANCH_DEPTH) continue;
      const first = !inFlow.has(k);
      inFlow.add(k);
      branches.push({ from: parent, ...short(k), depth });
      if (first) walk(k, k, depth + 1);
    }
  };
  for (const s of spine) walk(s.id, s.id, 1);

  // 데이터 접근 + 중복 의심
  const touches = [];
  for (const id of inFlow) for (const t of dataTouches.get(id) ?? []) touches.push({ fn: id, ...t });
  const dupData = [];
  const groups = new Map();
  for (const t of touches) {
    if (t.kind !== 'table' || t.op !== 'select') continue;
    const key = `${t.kind}:${t.name}:${t.op}`;
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(t.fn);
  }
  for (const [key, fns] of groups) {
    if (fns.size < 2) continue;
    const outside = [...(touchIndex.get(key) ?? [])].filter((f) => !inFlow.has(f));
    dupData.push({ key, name: key.split(':')[1], op: 'select', fns: [...fns].map(short), outsideCount: outside.length });
  }
  const dupNames = [];
  for (const id of inFlow) {
    const others = sameNameElsewhere(id);
    if (others.length) dupNames.push({ fn: short(id), others: others.map(short) });
  }

  // 먼지: 이 흐름이 닿지 않은 앱 코드 파일
  const reachedFiles = new Set([...inFlow].map((id) => nodes.get(id).source_file));
  const allFiles = new Set([...callablesByFile.keys()]);
  const dust = [...allFiles].filter((f) => !reachedFiles.has(f));

  // 기획 문서에서 뽑은 예상 흐름과 코드 대조 결과(있으면). graphify-out/flow-check/<key>-expected.json · <key>-compare.json
  const readCheck = (kind) => {
    const p = join(ROOT, `graphify-out/flow-check/${flow.key}-${kind}.json`);
    if (!existsSync(p)) return null;
    try { return JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, '')); } catch { return null; }
  };
  const expected = readCheck('expected');
  const compare = readCheck('compare');

  return {
    key: flow.key, name: flow.name, entry: short(entry), expected, compare,
    spine, branches, touches, dupData, dupNames,
    reachedFiles: [...reachedFiles], dustCount: dust.length, dust,
  };
}

// 사람이 코드를 확인하고 남긴 판정. 키: table:<테이블> 또는 name:<함수 라벨>
const NOTES = {
  'table:works': { verdict: '실제 중복', text: 'chatAction이 작품 소유를 확인한 직후, getWorkSystemInstruction 안의 checkOwnership이 같은 조건(id·owner_id·deleted_at)으로 works를 한 번 더 조회합니다. 요청마다 왕복 1회가 더 듭니다. 확인 결과를 넘겨받게 하면 줄일 수 있습니다.' },
  'table:kb_nodes': { verdict: '목적이 다름', ok: true, text: 'chatAction은 대상 문서가 있는지만 확인하고, mentions는 본문을 읽고, 문서 계획 쪽은 폴더·템플릿 후보를 찾습니다. 같은 테이블이지만 읽는 내용이 달라 합칠 대상은 아닙니다.' },
  'name:readBalance()': { verdict: '구현 두 벌', text: '둘 다 지갑 잔액을 읽지만 paid-generation은 service-role로 wallets를 직접, economy/summary는 세션 클라이언트로 getAiWalletStatus를 거칩니다. 생성 쪽은 RLS 공백 때문에 일부러 admin을 쓰는 것이라 통합하려면 그 제약을 유지해야 합니다.' },
  'name:readStatus()': { verdict: '복사본', text: 'providers/errors와 decision/errors에 4xx·5xx 상태 코드를 읽는 같은 로직이 따로 있습니다. 작지만 공통 유틸로 뺄 수 있습니다.' },
  'name:failed()': { verdict: '이름만 같음', ok: true, text: '각 파일 안에서만 쓰는 실패 결과 생성 헬퍼로, 반환 타입이 달라 문제 없습니다.' },
};

const out = {
  builtAtCommit: graph.built_at_commit,
  generatedAt: new Date().toISOString(),
  notes: NOTES,
  flows: FLOWS.map(buildFlow),
};
writeFileSync(join(ROOT, 'graphify-out/flow-spine.json'), JSON.stringify(out, null, 1));
const embed = { ...out, flows: out.flows.map((f) => { const kept = { ...f }; delete kept.dust; return kept; }) };
const template = readFileSync(join(ROOT, 'scripts/flow-spine.template.html'), 'utf8');
writeFileSync(join(ROOT, 'graphify-out/flow-spine.html'),
  template.replace('/*__DATA__*/null', JSON.stringify(embed).replace(/</g, '\\u003c')));
for (const f of out.flows) {
  if (f.missing) { console.log(`[${f.key}] 진입 함수를 찾지 못함`); continue; }
  console.log(`[${f.key}] ${f.name}: 줄기 ${f.spine.length} · 곁가지 ${f.branches.length} · 데이터 접근 ${f.touches.length} · 같은 테이블 중복 조회 ${f.dupData.length} · 같은 이름 함수 ${f.dupNames.length} · 닿지 않은 파일 ${f.dustCount}`);
}
