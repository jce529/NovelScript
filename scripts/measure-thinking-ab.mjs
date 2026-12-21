// gemini-3.5-flash 사고 수준(thinkingLevel)별 원가·품질 A/B 측정. Supabase·ai_usage를 쓰지 않고 키 값은 출력하지 않는다.
// 3.5 계열은 thinkingBudget 대신 thinkingLevel(minimal/low/medium/high)을 쓴다.
//
// 사용 (생성 호출이 발생해 Gemini 요금이 든다):
//   node --env-file=.env.local scripts/measure-thinking-ab.mjs --chapter 회차.txt --docs a.md,b.md \
//     --facts 변경사항.txt --expect 기대수정.json --levels default,minimal,low,medium --runs 2 --out <결과폴더>
//
// 품질 지표(자동, 단순 프록시):
//   - 변경분 JSON 유효율, 기대 키워드 적중률(--facts로 설정 변경을 강제하고 --expect로 키워드 지정)
//   - 본문 평균 글자수·잘림(MAX_TOKENS) 횟수. 본문 문체 품질은 --out에 저장된 결과를 직접 읽어 비교한다.
// 산정 기준은 .planning/business/토큰단가-산정.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { GoogleGenAI } from "@google/genai";

const PRICE_USD_PER_M = { input: 1.5, output: 9.0 };
const USD_TO_KRW = 1400;
const KRW_PER_WALLET_TOKEN = 7; // 2026-10-27 확정 환산값
const DOCS_PER_CHAPTER = 10;
const CHAPTERS_PER_MONTH = 30;
const SCENARIO_INPUT_TOKENS = 54_900; // 3절 시나리오(설정 문서 10개 + 직전 회차 등)

function parseArgs(argv) {
  const args = { gap: 8, runs: 2, model: "gemini-3.5-flash", maxOutput: 16384, docs: [], levels: ["default", "minimal", "low", "medium"] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--chapter") args.chapter = argv[++i];
    else if (a === "--docs") args.docs = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--facts") args.facts = argv[++i];
    else if (a === "--expect") args.expect = argv[++i];
    else if (a === "--levels") args.levels = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--runs") args.runs = Number(argv[++i]);
    else if (a === "--model") args.model = argv[++i];
    else if (a === "--max-output") args.maxOutput = Number(argv[++i]);
    else if (a === "--gap") args.gap = Number(argv[++i]);
    else if (a === "--out") args.out = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv);
if (!args.chapter || !args.docs.length) {
  console.log("사용: --chapter <회차.txt> --docs a.md,b.md [--facts 변경사항.txt] [--expect 기대수정.json] [--levels default,minimal,low,medium] [--runs N] [--out 폴더]");
  process.exit(1);
}
if (!process.env.GEMINI_API_KEY) {
  console.log("GEMINI_API_KEY가 설정되지 않았다. node --env-file=<env파일> 로 실행하라.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { retryOptions: { attempts: 1 } } });
const read = (path) => readFileSync(path, "utf8");
const chapter = read(args.chapter);
const docs = args.docs.map((path) => ({ path, name: basename(path), text: read(path) }));
const facts = args.facts ? read(args.facts) : "";
const expect = args.expect ? JSON.parse(read(args.expect)) : {};
if (args.out) mkdirSync(args.out, { recursive: true });

const SYSTEM = "당신은 웹소설 작가를 돕는 한국어 집필 보조 AI입니다.";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(contents, level) {
  const config = { systemInstruction: SYSTEM, maxOutputTokens: args.maxOutput, temperature: 0.9 };
  if (level !== "default") config.thinkingConfig = { thinkingLevel: level.toUpperCase() };
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await ai.models.generateContent({ model: args.model, contents, config });
      break;
    } catch (err) {
      const transient = err?.status === 429 || err?.status === 503;
      if (!transient || attempt >= 6) throw err;
      console.log(`  (일시 오류 ${err.status}, ${attempt * 10}초 후 재시도 ${attempt}/5)`);
      await sleep(attempt * 10_000);
    }
  }
  const meta = res.usageMetadata ?? {};
  const text = (res.candidates?.[0]?.content?.parts ?? []).filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  return {
    input: meta.promptTokenCount ?? 0,
    output: meta.candidatesTokenCount ?? 0,
    thoughts: meta.thoughtsTokenCount ?? 0,
    finish: res.candidates?.[0]?.finishReason ?? "?",
    text,
  };
}

function parsePatch(text) {
  const cleaned = text.replace(/```(?:json)?/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start < 0 || end < start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const docBlock = docs.map((d, i) => `# 설정 문서 ${i + 1}\n${d.text}`).join("\n\n");
const bodyPrompt = `${docBlock}\n\n# 직전 회차\n${chapter}\n\n위 설정과 직전 회차를 바탕으로 다음 회차를 한국어로 약 4,000자(공백 포함) 분량으로 써줘.`;
const factsBlock = facts ? `# 이번 회차에서 새로 확정된 사실\n${facts}\n\n` : "";
const patchPrompt = (doc) =>
  `# 설정 문서\n${doc.text}\n\n${factsBlock}# 이번 회차\n${chapter}\n\n이번 회차 내용과 새로 확정된 사실을 반영해 이 설정 문서에서 수정이 필요한 부분만 JSON 배열 [{"찾을 문장": "...", "바꿀 문장": "..."}] 로만 출력해. 바꿀 부분이 없으면 []만 출력해.`;

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const avg = (rows, key) => (rows.length ? sum(rows, key) / rows.length : 0);
const toKrw = (input, outputWithThoughts) => ((input * PRICE_USD_PER_M.input + outputWithThoughts * PRICE_USD_PER_M.output) / 1e6) * USD_TO_KRW;

const summaries = [];
for (const level of args.levels) {
  console.log(`\n=== thinkingLevel: ${level} ===`);
  const body = [];
  const patch = [];
  let failed = 0;
  let unsupported = false;
  const tasks = [
    ...Array.from({ length: args.runs }, (_, i) => ({ kind: "body", id: `body-${i + 1}`, prompt: bodyPrompt })),
    ...docs.flatMap((d) => Array.from({ length: args.runs }, (_, i) => ({ kind: "patch", id: `patch-${d.name}-${i + 1}`, doc: d, prompt: patchPrompt(d) }))),
  ];
  for (const task of tasks) {
    if (unsupported) break;
    await sleep(args.gap * 1000); // 분당 요청·토큰 한도(429) 회피용 간격
    let r;
    try {
      r = await call(task.prompt, level);
    } catch (err) {
      if (err?.status === 400) {
        console.log(`  이 수준은 지원되지 않는다 (400): ${String(err.message).slice(0, 120)}`);
        unsupported = true;
        break;
      }
      failed++;
      console.log(`  ${task.id}: 실패 (${err?.status ?? "?"}) — 건너뜀`);
      continue;
    }
    if (task.kind === "body") body.push(r);
    else {
      const edits = parsePatch(r.text);
      r.valid = edits !== null;
      r.editCount = edits?.length ?? 0;
      const joined = edits ? edits.map((e) => `${e["찾을 문장"] ?? ""} ${e["바꿀 문장"] ?? ""}`).join(" ") : "";
      const keywords = expect[task.doc.name] ?? [];
      r.expected = keywords.length;
      r.hits = keywords.filter((k) => joined.includes(k)).length;
      patch.push(r);
    }
    console.log(`  ${task.id}: 입력 ${r.input} · 출력 ${r.output} · 사고 ${r.thoughts} · ${r.finish}${task.kind === "patch" ? ` · 수정 ${r.editCount}건${r.valid ? "" : " (JSON 오류)"}` : ` · ${r.text.length}자`}`);
    if (args.out) {
      const dir = join(args.out, level);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${task.id}.txt`), r.text, "utf8");
    }
  }
  if (unsupported) {
    summaries.push({ level, unsupported: true });
    continue;
  }
  const out = avg(body, "output") + DOCS_PER_CHAPTER * avg(patch, "output");
  const th = avg(body, "thoughts") + DOCS_PER_CHAPTER * avg(patch, "thoughts");
  const perChapterKrw = toKrw(SCENARIO_INPUT_TOKENS, out + th);
  const expectedTotal = sum(patch, "expected");
  summaries.push({
    level,
    failed,
    bodyThoughts: avg(body, "thoughts"),
    patchThoughts: avg(patch, "thoughts"),
    patchOutput: avg(patch, "output"),
    bodyChars: body.length ? body.reduce((s, r) => s + r.text.length, 0) / body.length : 0,
    truncated: [...body, ...patch].filter((r) => r.finish === "MAX_TOKENS").length,
    validRate: patch.length ? patch.filter((r) => r.valid).length / patch.length : 0,
    hitRate: expectedTotal ? sum(patch, "hits") / expectedTotal : null,
    perChapterKrw,
    monthlyKrw: perChapterKrw * CHAPTERS_PER_MONTH,
  });
}

console.log("\n=== 요약 (회차당: 본문 1 + 설정 문서 10건, 입력은 시나리오 54,900토큰 고정) ===");
const base = summaries.find((s) => s.level === "default" && !s.unsupported);
for (const s of summaries) {
  if (s.unsupported) {
    console.log(`${s.level}: 미지원`);
    continue;
  }
  const saving = base ? ` (default 대비 ${(((s.monthlyKrw - base.monthlyKrw) / base.monthlyKrw) * 100).toFixed(0)}%)` : "";
  console.log(
    `${s.level}: 사고 본문 ${s.bodyThoughts.toFixed(0)} · 변경분 ${s.patchThoughts.toFixed(0)} | 변경분 출력 ${s.patchOutput.toFixed(0)} | 회차당 ${s.perChapterKrw.toFixed(0)}원 · 월 ${s.monthlyKrw.toFixed(0)}원 (${(s.monthlyKrw / KRW_PER_WALLET_TOKEN).toFixed(0)} 토큰)${saving}`,
  );
  console.log(
    `    품질: JSON 유효 ${(s.validRate * 100).toFixed(0)}% · 기대 키워드 적중 ${s.hitRate === null ? "-" : `${(s.hitRate * 100).toFixed(0)}%`} · 본문 평균 ${s.bodyChars.toFixed(0)}자 · 잘림 ${s.truncated}건 · 실패 ${s.failed}건`,
  );
}
if (args.out) console.log(`\n생성 결과 저장 위치: ${args.out} (본문 문체는 직접 읽어 비교)`);
