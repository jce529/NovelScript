// gemini-3.5-flash의 한국어 토큰 비율(r)과 사고 토큰 비율(N)을 실측한다.
// Supabase를 쓰지 않으며 ai_usage에도 기록하지 않는다. 키 값은 출력하지 않는다.
//
// 사용 (토큰 비율만, 무료):
//   node --env-file=.env.local scripts/measure-gemini-tokens.mjs --chapter 회차.txt --docs 설정1.md,설정2.md
// 생성 호출까지 (Gemini 요금 발생, 호출당 수십~수백 원):
//   node --env-file=.env.local scripts/measure-gemini-tokens.mjs --chapter 회차.txt --docs 설정1.md,설정2.md --generate --runs 3
//
// 입력 파일은 실제 작품의 한국어 텍스트(회차 약 4,000자, 설정 문서 약 2,000자)를 쓴다.
// 산정 기준은 .planning/business/토큰단가-산정.md.
import { readFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";

const PRICE_USD_PER_M = { input: 1.5, output: 9.0 };
const USD_TO_KRW = 1400;
const KRW_PER_WALLET_TOKEN = 10;
const DOCS_PER_CHAPTER = 10;
const CHAPTERS_PER_MONTH = 30;

function parseArgs(argv) {
  const args = { runs: 1, model: "gemini-3.5-flash", maxOutput: 16384, generate: false, docs: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--chapter") args.chapter = argv[++i];
    else if (a === "--docs") args.docs = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--runs") args.runs = Number(argv[++i]);
    else if (a === "--model") args.model = argv[++i];
    else if (a === "--max-output") args.maxOutput = Number(argv[++i]);
    else if (a === "--generate") args.generate = true;
  }
  return args;
}

const args = parseArgs(process.argv);
if (!args.chapter) {
  console.log("사용: --chapter <회차.txt> [--docs a.md,b.md] [--generate] [--runs N] [--model ID] [--max-output N]");
  process.exit(1);
}
if (!process.env.GEMINI_API_KEY) {
  console.log("GEMINI_API_KEY가 설정되지 않았다. node --env-file=<env파일> 로 실행하라.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { retryOptions: { attempts: 1 } } });
const read = (path) => readFileSync(path, "utf8");
const chapter = read(args.chapter);
const docs = args.docs.map((path) => ({ path, text: read(path) }));

async function count(text) {
  const res = await ai.models.countTokens({ model: args.model, contents: text });
  return res.totalTokens ?? 0;
}

// 1) 한국어 토큰 비율 r (countTokens는 무료)
console.log(`모델: ${args.model}`);
console.log("\n[1] 한국어 토큰 비율 (글자수는 공백 포함)");
let totalChars = 0;
let totalTokens = 0;
for (const item of [{ path: args.chapter, text: chapter }, ...docs]) {
  const tokens = await count(item.text);
  const chars = item.text.length;
  totalChars += chars;
  totalTokens += tokens;
  console.log(`  ${item.path}: ${chars}자 → ${tokens}토큰 (${(tokens / chars).toFixed(2)} 토큰/자)`);
}
console.log(`  합계: ${totalChars}자 → ${totalTokens}토큰, r = ${(totalTokens / totalChars).toFixed(2)} 토큰/자`);

if (!args.generate) {
  console.log("\n생성 호출은 하지 않았다. 사고 토큰 비율(N)을 재려면 --generate를 붙여라(요금 발생).");
  process.exit(0);
}

// 2) 생성 호출: 앱과 같은 설정(thinkingConfig 미설정, temperature 0.9)
const SYSTEM = "당신은 웹소설 작가를 돕는 한국어 집필 보조 AI입니다.";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(contents) {
  let res;
  // 일시적 과부하(429·503)는 대기 후 재시도한다. 앱 어댑터는 재시도하지 않으며 측정 안정화용이다.
  for (let attempt = 1; ; attempt++) {
    try {
      res = await ai.models.generateContent({
        model: args.model,
        contents,
        config: { systemInstruction: SYSTEM, maxOutputTokens: args.maxOutput, temperature: 0.9 },
      });
      break;
    } catch (err) {
      const transient = err?.status === 429 || err?.status === 503;
      if (!transient || attempt >= 6) throw err;
      console.log(`  (일시 오류 ${err.status}, ${attempt * 10}초 후 재시도 ${attempt}/5)`);
      await sleep(attempt * 10_000);
    }
  }
  const meta = res.usageMetadata ?? {};
  return {
    input: meta.promptTokenCount ?? 0,
    output: meta.candidatesTokenCount ?? 0,
    thoughts: meta.thoughtsTokenCount ?? 0,
    finish: res.candidates?.[0]?.finishReason ?? "?",
  };
}

const docBlock = docs.map((d, i) => `# 설정 문서 ${i + 1}\n${d.text}`).join("\n\n");
const scenarios = {
  body: Array.from({ length: args.runs }, () =>
    `${docBlock}\n\n# 직전 회차\n${chapter}\n\n위 설정과 직전 회차를 바탕으로 다음 회차를 한국어로 약 4,000자(공백 포함) 분량으로 써줘.`,
  ),
  patch: docs.flatMap((d) =>
    Array.from({ length: args.runs }, () =>
      `# 설정 문서\n${d.text}\n\n# 이번 회차\n${chapter}\n\n이번 회차 내용을 반영해 이 설정 문서에서 수정이 필요한 부분만 JSON 배열 [{"찾을 문장": "...", "바꿀 문장": "..."}] 로만 출력해. 바꿀 부분이 없으면 []만 출력해.`,
    ),
  ),
};

console.log(`\n[2] 생성 호출 (본문 ${scenarios.body.length}회, 설정 문서 변경분 ${scenarios.patch.length}회, maxOutputTokens ${args.maxOutput})`);
const results = {};
for (const [name, prompts] of Object.entries(scenarios)) {
  results[name] = [];
  for (const prompt of prompts) {
    let r;
    try {
      r = await call(prompt);
    } catch (err) {
      console.log(`  ${name}: 실패 (${err?.status ?? "?"}) — 건너뜀`);
      continue;
    }
    results[name].push(r);
    console.log(`  ${name}: 입력 ${r.input} · 출력 ${r.output} · 사고 ${r.thoughts} · ${r.finish}`);
  }
}

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const avg = (rows, key) => (rows.length ? sum(rows, key) / rows.length : 0);
const toKrw = (input, outputWithThoughts) =>
  ((input * PRICE_USD_PER_M.input + outputWithThoughts * PRICE_USD_PER_M.output) / 1e6) * USD_TO_KRW;

console.log("\n[3] 요약");
for (const [name, rows] of Object.entries(results)) {
  if (!rows.length) continue;
  const n = sum(rows, "output") ? sum(rows, "thoughts") / sum(rows, "output") : 0;
  console.log(
    `  ${name}: 평균 입력 ${avg(rows, "input").toFixed(0)} · 출력 ${avg(rows, "output").toFixed(0)} · 사고 ${avg(rows, "thoughts").toFixed(0)} · N(사고/출력) = ${(n * 100).toFixed(0)}%`,
  );
}

const body = results.body;
const patch = results.patch;
if (body.length && patch.length) {
  const input = avg(body, "input") + DOCS_PER_CHAPTER * avg(patch, "input");
  const out = avg(body, "output") + DOCS_PER_CHAPTER * avg(patch, "output");
  const th = avg(body, "thoughts") + DOCS_PER_CHAPTER * avg(patch, "thoughts");
  const perChapterKrw = toKrw(input, out + th);
  const monthlyKrw = perChapterKrw * CHAPTERS_PER_MONTH;
  console.log(`\n[4] 작가 1인 1일 1회차 (본문 1 + 설정 문서 ${DOCS_PER_CHAPTER}건 변경분) 환산`);
  console.log(`  회차당 입력 ${input.toFixed(0)} · 출력 ${out.toFixed(0)} · 사고 ${th.toFixed(0)}`);
  console.log(`  회차당 원가 약 ${perChapterKrw.toFixed(0)}원 (${(perChapterKrw / KRW_PER_WALLET_TOKEN).toFixed(1)} 토큰)`);
  console.log(`  월 원가(${CHAPTERS_PER_MONTH}회차) 약 ${monthlyKrw.toFixed(0)}원, 월 손익분기 매출 약 ${(monthlyKrw * 1.15).toFixed(0)}원`);
}
