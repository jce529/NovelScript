# Phase 02 — 발견된 버그

Phase 2(스튜디오 코어) 코드에서 원인이 발생한 버그를 모은다.

| ID | 제목 | 심각도 | 발견 | 상태 |
|---|---|---|---|---|
| BUG-05 | [공용 Select 팝업이 스크롤·드래그 때 트리거를 따라오지 않음](BUG-05-select-popup-detaches-on-scroll.md) | medium | 2026-11-03 | fixed-pending-device-check |
| BUG-06 | [회차 목록 드래그 손잡이의 aria-describedby hydration 경고](BUG-06-dnd-described-by-hydration.md) | low | 2026-12-23 | open |

완전히 고쳐진 버그는 이 폴더에서 지우고 `.planning/fixed/`로 옮긴다 — 현재: [`02-01 회차 동시 생성 순번 경합 수정.md`](../../../fixed/02-01%20%ED%9A%8C%EC%B0%A8%20%EB%8F%99%EC%8B%9C%20%EC%83%9D%EC%84%B1%20%EC%88%9C%EB%B2%88%20%EA%B2%BD%ED%95%A9%20%EC%88%98%EC%A0%95.md) (BUG-01) · [`02-02 템플릿 툴바 좁은 폭 깨짐 수정.md`](../../../fixed/02-02%20%ED%85%9C%ED%94%8C%EB%A6%BF%20%ED%88%B4%EB%B0%94%20%EC%A2%81%EC%9D%80%20%ED%8F%AD%20%EA%B9%A8%EC%A7%90%20%EC%88%98%EC%A0%95.md) (BUG-02) · [`02-03 트리 행 이름 잘림과 버튼 동시 표시 수정.md`](../../../fixed/02-03%20%ED%8A%B8%EB%A6%AC%20%ED%96%89%20%EC%9D%B4%EB%A6%84%20%EC%9E%98%EB%A6%BC%EA%B3%BC%20%EB%B2%84%ED%8A%BC%20%EB%8F%99%EC%8B%9C%20%ED%91%9C%EC%8B%9C%20%EC%88%98%EC%A0%95.md) (BUG-03)

## 템플릿

새 버그는 `BUG-NN-짧은-슬러그.md`로 추가하고 위 표에 한 줄 넣는다. 완전히 고쳐지면 이 폴더에서 삭제하고 `.planning/fixed/{phase}-{번호} 간단한 정리.md`로 옮긴다.
