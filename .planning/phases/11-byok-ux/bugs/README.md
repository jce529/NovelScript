# Phase 11 — 발견된 버그

BYOK UX 코드에서 원인이 발생한 버그를 모은다.

| ID | 제목 | 심각도 | 발견 | 상태 |
|---|---|---|---|---|

열린 버그 없음. 완전히 고쳐진 버그는 이 폴더에서 지우고 `.planning/fixed/`로 옮긴다 — 현재: [`11-01 invalid_key 설정 링크 nativeButton 경고 수정.md`](../../../fixed/11-01%20invalid_key%20%EC%84%A4%EC%A0%95%20%EB%A7%81%ED%81%AC%20nativeButton%20%EA%B2%BD%EA%B3%A0%20%EC%88%98%EC%A0%95.md) (BUG-01), [`11-02 BYOK 재전송 중복 호출 방지.md`](../../../fixed/11-02%20BYOK%20%EC%9E%AC%EC%A0%84%EC%86%A1%20%EC%A4%91%EB%B3%B5%20%ED%98%B8%EC%B6%9C%20%EB%B0%A9%EC%A7%80.md) (BUG-02), [`11-03 BYOK 키 복호화 전 쓰기 권한 확인.md`](../../../fixed/11-03%20BYOK%20%ED%82%A4%20%EB%B3%B5%ED%98%B8%ED%99%94%20%EC%A0%84%20%EC%93%B0%EA%B8%B0%20%EA%B6%8C%ED%95%9C%20%ED%99%95%EC%9D%B8.md) (BUG-03), [`11-04 BYOK 생성 잠금 MCP OAuth 경계 보강.md`](../../../fixed/11-04%20BYOK%20%EC%83%9D%EC%84%B1%20%EC%9E%A0%EA%B8%88%20MCP%20OAuth%20%EA%B2%BD%EA%B3%84%20%EB%B3%B4%EA%B0%95.md) (BUG-04), [`11-05 재생성 모달 동의 카드 포커스와 alert 수정.md`](../../../fixed/11-05%20%EC%9E%AC%EC%83%9D%EC%84%B1%20%EB%AA%A8%EB%8B%AC%20%EB%8F%99%EC%9D%98%20%EC%B9%B4%EB%93%9C%20%ED%8F%AC%EC%BB%A4%EC%8A%A4%EC%99%80%20alert%20%EC%88%98%EC%A0%95.md) (BUG-05), [`11-06 실제 있는 서비스 키만 대체 후보로 제안.md`](../../../fixed/11-06%20%EC%8B%A4%EC%A0%9C%20%EC%9E%88%EB%8A%94%20%EC%84%9C%EB%B9%84%EC%8A%A4%20%ED%82%A4%EB%A7%8C%20%EB%8C%80%EC%B2%B4%20%ED%9B%84%EB%B3%B4%EB%A1%9C%20%EC%A0%9C%EC%95%88.md) (BUG-06)

## 템플릿

새 버그는 `BUG-NN-짧은-슬러그.md`로 추가하고 위 표에 한 줄 넣는다. 완전히 고쳐지면 이 폴더에서 삭제하고 `.planning/fixed/{phase}-{번호} 간단한 정리.md`로 옮긴다.
