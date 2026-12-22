# Phase 04 — 발견된 버그

Phase 4(AI Gateway) 코드에서 원인이 발생한 버그를 모았다. 발견 자체는 08-09 체크포인트(2026-09-18, Chrome + 실제 Gemini)에서 이뤄졌지만, 코드 원인은 Phase 4에 있어 이 폴더로 옮겼다(`.planning/phases/08-provider-adapter-idempotent-debit/bugs/`에서 이동, 2026-09-22).

| ID | 제목 | 심각도 | 발견 | 상태 |
|---|---|---|---|---|
| [BUG-01](BUG-01-proposal-save-nested-category-folder.md) | 하위 폴더가 있는 카테고리에서 AI 문서 제안 저장·빠른 추가 실패 | High | 2026-09-18 | Phase 15로 승격 |
| [BUG-05](BUG-05-wallet-gauge-stale-balance.md) | 잔액 부족·BYOK→서비스 전환 뒤 지갑 게이지가 옛 잔액 표시 | Low | 2026-12-22 | 수정·브라우저 확인 완료, bug-complete 대기 |

완전히 고쳐진 버그는 이 폴더에서 지우고 `.planning/fixed/`로 옮긴다 — 현재: [`04-02 멘션 자동완성 키보드 선택 수정.md`](../../../fixed/04-02%20멘션%20자동완성%20키보드%20선택%20수정.md) (BUG-02), [`04-03 챕터 편집기 가로 스크롤 수정.md`](../../../fixed/04-03%20챕터%20편집기%20가로%20스크롤%20수정.md) (BUG-03), [`04-04 입력 비용 미반영 출력 상한 수정.md`](../../../fixed/04-04%20%EC%9E%85%EB%A0%A5%20%EB%B9%84%EC%9A%A9%20%EB%AF%B8%EB%B0%98%EC%98%81%20%EC%B6%9C%EB%A0%A5%20%EC%83%81%ED%95%9C%20%EC%88%98%EC%A0%95.md) (BUG-04).

## 템플릿

새 버그는 `BUG-NN-짧은-슬러그.md`로 추가하고 위 표에 한 줄 넣는다. 필드: 상태·심각도·발견일·발생 phase / 재현 / 기대 / 실제 / 원인 / 수정 방향 / 검증 방법. 완전히 고쳐지면 이 폴더에서 삭제하고 `.planning/fixed/{phase}-{번호} 간단한 정리.md`로 옮긴다 (CLAUDE.md "버그 문서화 규칙" 참고).
