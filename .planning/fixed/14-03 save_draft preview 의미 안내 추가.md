---
id: 14-03
title: `save_draft`·`propose_kb_document` 응답 preview(앞뒤 문맥) 의미 안내 추가
fixed: 2026-12-13
files:
  - lib/mcp/tools/proposals.ts
  - tests/mcp/tools-proposals.test.ts
---

# 14-03: preview 의미 안내 추가

## 증상
회차 끝에 문장을 덧붙인 `save_draft` 응답에서 `preview[].after`가 빈 배열이었고, Claude는 "덧붙인 문장을 확인하지 못했다"고 보고했다.

## 원인
설계(0044)상 `before`/`after`는 바꾼 구간 앞뒤 문맥 문단이라 끝에 덧붙이면 `after`가 비는 게 맞다. 그런데 도구 설명·응답 어디에도 이 의미가 없어 "바뀐 뒤 내용"으로 읽혔다.

## 수정
응답 형식·RPC는 그대로 두고, 두 도구 설명에 `PREVIEW_LINE`을 추가했다(설명 400자 상한 유지). preview가 있는 응답에만 `previewNote`를 붙인다.

## 검증
- 단위 `tests/mcp/tools-proposals.test.ts`: 설명 문구, previewNote 유무.
- 실제 커넥터 4.2 PASS(2026-12-13): 끝에 덧붙인 수정이 `after: []`와 `previewNote`를 함께 받음.

## 커밋
- `db85238` 문서화, `f4a533d` 수정, `398bbc9` 판정 기록
