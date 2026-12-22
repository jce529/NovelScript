# Phase 11 — 발견된 버그

BYOK UX 코드에서 원인이 발생한 버그를 모은다.

| ID | 제목 | 심각도 | 발견 | 상태 |
|---|---|---|---|---|
| [BUG-05](BUG-05-modal-replacement-card-focus-and-alert.md) | 문서 재생성 모달의 대체 동의 카드에 초기 포커스와 `role=alert`가 없음 | medium | 2026-12-22 | open (`c9b4e16`로 수정·재검증됨, 문서 종결만 남음 → `/bug-complete`) |
| [BUG-06](BUG-06-replacement-offers-unavailable-service-key.md) | 서비스 키가 없는 제공자에도 서비스 키로 대신 보내기를 권함 | medium | 2026-12-22 | open (`79ece7d`로 수정·재검증됨, 문서 종결만 남음 → `/bug-complete`) |

완전히 고쳐진 버그는 이 폴더에서 지우고 `.planning/fixed/`로 옮긴다 — 현재: [`11-01 invalid_key 설정 링크 nativeButton 경고 수정.md`](../../../fixed/11-01%20invalid_key%20%EC%84%A4%EC%A0%95%20%EB%A7%81%ED%81%AC%20nativeButton%20%EA%B2%BD%EA%B3%A0%20%EC%88%98%EC%A0%95.md) (BUG-01), [`11-02 BYOK 재전송 중복 호출 방지.md`](../../../fixed/11-02%20BYOK%20%EC%9E%AC%EC%A0%84%EC%86%A1%20%EC%A4%91%EB%B3%B5%20%ED%98%B8%EC%B6%9C%20%EB%B0%A9%EC%A7%80.md) (BUG-02), [`11-03 BYOK 키 복호화 전 쓰기 권한 확인.md`](../../../fixed/11-03%20BYOK%20%ED%82%A4%20%EB%B3%B5%ED%98%B8%ED%99%94%20%EC%A0%84%20%EC%93%B0%EA%B8%B0%20%EA%B6%8C%ED%95%9C%20%ED%99%95%EC%9D%B8.md) (BUG-03), [`11-04 BYOK 생성 잠금 MCP OAuth 경계 보강.md`](../../../fixed/11-04%20BYOK%20%EC%83%9D%EC%84%B1%20%EC%9E%A0%EA%B8%88%20MCP%20OAuth%20%EA%B2%BD%EA%B3%84%20%EB%B3%B4%EA%B0%95.md) (BUG-04)

## 템플릿

새 버그는 `BUG-NN-짧은-슬러그.md`로 추가하고 위 표에 한 줄 넣는다. 완전히 고쳐지면 이 폴더에서 삭제하고 `.planning/fixed/{phase}-{번호} 간단한 정리.md`로 옮긴다.
