# Phase 09 — 발견된 버그

Phase 9(OpenAI·Anthropic 어댑터) 코드/절차에서 원인이 발생한 버그를 모은다.

| ID | 제목 | 심각도 | 발견 | 상태 |
|---|---|---|---|---|
| [BUG-02](BUG-02-default-model-silent-fallback.md) | 계정 기본 모델을 쓸 수 없을 때 이유 설명 없이 조용히 대체됨 | medium | 2026-10-07 | open (남은 항목 1~3 완료 2026-12-23, 삭제/무효는 같은 안내로 결정, 브라우저 확인 대기 — 문서 "남은 부분 처리" 참조) |

완전히 고쳐진 버그는 이 폴더에서 지우고 `.planning/fixed/`로 옮긴다 — 현재: [`09-01 UAT 계정 정리 CLI.md`](../../../fixed/09-01%20UAT%20%EA%B3%84%EC%A0%95%20%EC%A0%95%EB%A6%AC%20CLI.md) (BUG-01), [`09-04 제공자 SDK base URL 고정.md`](../../../fixed/09-04%20%EC%A0%9C%EA%B3%B5%EC%9E%90%20SDK%20base%20URL%20%EA%B3%A0%EC%A0%95.md) (BUG-04), [`09-03 서비스 키 없는 모델 비활성 안내.md`](../../../fixed/09-03%20%EC%84%9C%EB%B9%84%EC%8A%A4%20%ED%82%A4%20%EC%97%86%EB%8A%94%20%EB%AA%A8%EB%8D%B8%20%EB%B9%84%ED%99%9C%EC%84%B1%20%EC%95%88%EB%82%B4.md) (BUG-03)

## 템플릿

새 버그는 `BUG-NN-짧은-슬러그.md`로 추가하고 위 표에 한 줄 넣는다. 완전히 고쳐지면 이 폴더에서 삭제하고 `.planning/fixed/{phase}-{번호} 간단한 정리.md`로 옮긴다.
