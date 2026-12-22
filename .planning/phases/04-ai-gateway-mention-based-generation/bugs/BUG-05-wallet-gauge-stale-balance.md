---
id: BUG-05
title: 잔액 부족으로 막히거나 BYOK에서 서비스 키로 돌아와도 지갑 게이지가 옛 잔액을 보여줌
status: open
severity: low
found: 2026-12-22
found_during: 04-12 체크포인트 5단계 (브라우저, 공유 DB)
origin_phase: 04 (04-11, 524979f)
files:
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanel.tsx
  - lib/ai/chat-request.ts
  - lib/ai/wallet-refresh.ts
---

# BUG-05: 지갑 게이지가 옛 잔액을 보여줌

## 증상
- 잔액 부족으로 전송이 막히면 "보유 토큰을 모두 사용해서 대화할 수 없어요."가 뜨는데, 바로 아래 게이지는 이전 잔액(48)을 그대로 보여준다.
- BYOK 모델에서 서비스 키 모델로 돌아와도 게이지를 다시 조회하지 않는다. 04-12 기준은 "서비스로 돌아오면 최신 잔액이 보인다"이다.

## 재현
1. 회차 편집기의 AI 패널을 연다(게이지 48).
2. 창 포커스를 바꾸지 않은 채 다른 경로로 잔액이 0이 되게 한다(이번에는 `apply_wallet_delta`).
3. BYOK → 서비스 키로 모델을 바꾼다 → 게이지 48.
4. 메시지를 보낸다 → 서버가 막고 오류가 뜨지만 게이지는 48.

## 기대 / 실제
- 기대: 두 경우 모두 게이지가 0으로 갱신된다.
- 실제: 창 포커스가 돌아오거나 다음 대화가 성공해야 갱신된다. 서버 차단은 정상이라 잘못된 차감이나 호출은 없다.

## 원인
- `lib/ai/chat-request.ts`의 일반 실패 분기가 `refreshBalance: false`라서 `shouldRefreshWalletAfterChat`이 false를 돌려준다.
- `AiPanel.tsx`의 게이지 조회는 mount·focus·대화 종료에만 걸려 있고, `keySource` 변경에는 걸려 있지 않다.

## 수정 방향
- 잔액 부족으로 막힌 실패는 `refreshBalance: true`로 돌려준다.
- 모델 선택에서 `keySource`가 byok → service로 바뀌면 `refreshWallet('focus')`처럼 조용히 다시 조회한다.

## 검증
- `tests/ai/chat-request-lifecycle.test.ts`·`tests/ai/wallet-refresh.test.ts`에 잔액 부족 → 갱신 사례 추가.
- 브라우저에서 위 재현 순서로 0이 보이는지 확인.

## 적용 내용 (2026-12-22, `/bug-execute`)
- `lib/ai/chat-request.ts`: 일반 실패 분기에서 `failureKind`가 `insufficient_balance`일 때만 `refreshBalance: true`. 다른 실패는 그대로 false. 이 값을 함께 쓰는 `router.refresh()`도 거절·이미 처리됨 알림과 똑같이 실행된다.
- `lib/ai/wallet-refresh.ts`: 로딩 표시 없는 `keySource` 트리거와 `shouldRefreshWalletOnKeySourceChange`(byok → service만 true) 추가.
- `AiPanel.tsx`: `keySource`를 지켜보는 effect 하나로 다시 조회한다. 모델 선택, 대체 모델 동의(`handleUseServiceKey`), 대체 전송 성공 경로를 모두 포함한다. 이전 값 ref가 초기값으로 시작하므로 첫 렌더에는 `mount` 조회만 나간다.
- 테스트: 위 검증 절의 두 파일에 잔액 부족 → 갱신, 전환 판정, 조용한 갱신, 패널 연결(소스 문자열 검사) 사례 추가. `tests/ai` 단위 테스트 1005개와 `tsc --noEmit` 통과.
- master 병합(`b293f65`) 뒤 `tests/ai`·`tests/proposals`·`tests/settings` 단위 테스트 1307개와 `tsc --noEmit` 통과.
- 브라우저 확인 PASS (2026-12-22, 공유 DB, 창 포커스 변경 없이):
  - 화면 48, 실제 잔액 0에서 서비스 키로 전송 → 차단 문구와 함께 게이지 48 → 0.
  - BYOK 선택(게이지 숨김) 중 잔액을 48로 복구 → 서비스 키 모델 선택 → 게이지 48.
- `/bug-complete` 대기.
