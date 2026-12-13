---
id: BUG-03
title: `save_draft`·`propose_kb_document` 응답 `preview.before/after`의 의미가 설명되지 않아 비어 있는 것처럼 보임
status: open
severity: low
found: 2026-11-13
found_during: 14-09 Task 2 수동 인수, 관찰 3(Claude가 "after가 비어 덧붙인 문장을 확인 못 함"이라고 보고)
origin_phase: 14 (14-13 패치 형식, 0044 `mcp_patch_preview_side`)
files:
  - lib/mcp/tools/proposals.ts
---

# BUG-03: preview 의미 미설명

## 증상
Claude가 회차 끝에 문장을 덧붙이는 `save_draft`를 보냈더니 응답 `preview[].after`가 빈 배열이었다. Claude는 덧붙인 문장을 응답에서 확인하지 못했다고 보고했다.

## 기대 / 실제
- 설계(0044): `before`/`after`는 **수정된 구간의 앞·뒤 문맥 문단**(최대 2문단, 240자)으로, 이음매를 확인하라는 용도다. 바뀐 뒤 텍스트가 아니다. 끝에 덧붙이면 뒤 문맥이 없으니 `after`는 비는 게 맞다.
- 실제: 도구 설명·응답 어디에도 이 의미가 없어서 `after` = "바뀐 뒤 내용"으로 읽힌다.

## 원인
`lib/mcp/tools/proposals.ts` 도구 설명(`SEAM_LINE`)과 `PROPOSAL_MESSAGE`가 preview 필드 의미를 말하지 않는다. 필드 이름 `before/after`가 바뀌기 전·후로 오해된다.

## 수정 방향 (사용자 확정 2026-12-13: 설명만 추가)
응답 형식(필드 이름·구조)과 RPC는 바꾸지 않는다.
- 두 도구 설명에 "응답의 preview는 바꾼 구간 앞(before)·뒤(after) 문맥 문단이에요. 끝에 덧붙이면 after가, 맨 앞에 넣으면 before가 비어요." 한 줄을 추가한다.
- preview가 있는 응답에는 같은 뜻의 짧은 안내를 `previewNote`로 덧붙인다(`message`는 그대로). 응답 DTO 테스트를 갱신한다.

## 적용 내용 (2026-12-13, bug-execute)
- `lib/mcp/tools/proposals.ts`: 두 도구 설명에 `PREVIEW_LINE`("응답 preview의 before/after는 바꾼 구간 앞뒤 문맥 문단이에요. 끝에 덧붙이면 after가 비어요.")을 추가했다(설명 400자 상한 유지). preview가 있는 응답에만 `previewNote`(`PREVIEW_NOTE`)를 붙인다. 필드 이름·RPC는 바꾸지 않았다.
- 테스트(`tests/mcp/tools-proposals.test.ts`): 설명 문구, preview가 있으면 previewNote가 있고 preview가 없거나 형식이 잘못됐으면 previewNote도 없음.

## 검증
- 단위: `tests/mcp/tools-proposals.test.ts`(설명 문구·previewNote 유무), `tool-annotations` 회귀.
- 수동: 실제 Claude에서 끝에 덧붙이는 `save_draft` 후 Claude가 preview를 올바로 해석하는지(14-09 재판정 4.2).
