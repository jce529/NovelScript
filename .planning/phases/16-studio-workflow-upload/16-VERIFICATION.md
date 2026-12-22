---
phase: 16-studio-workflow-upload
verified: 2026-10-02
status: gaps_found
score: static checks only (tsc/eslint clean, 4 new unit tests pass); runtime/browser unverified
gaps:
  - truth: "Jev가 업로드 파일을 분류해 트리로 제안하고, 승인한 배치대로 저장된다"
    status: unverified
    reason: "실제 Jev 연결·DB 없이 구현만 됨"
    missing:
      - "실제 Jev 호출로 분류 제안이 오는지 / 미분류 처리"
      - "승인 후 실제 폴더 저장, 폴더 변경 시 실패 보고"
  - truth: "트리에서 드래그앤드롭으로 배치를 수정할 수 있다"
    status: unverified
    reason: "브라우저 UAT 미실시 (데스크탑 마우스, 모바일 터치 핸들)"
    missing:
      - "브라우저 UAT"
  - truth: "설정 문서에서 AI 대화·초안 삽입·문서 제안 저장이 회차와 동일하게 동작한다"
    status: unverified
    missing:
      - "브라우저 UAT, 과금 reason kb:<nodeId> 원장 확인"
  - truth: "모바일 세로 화면에서 스튜디오가 사용 가능하다"
    status: unverified
    missing:
      - "실제 모바일 기기/에뮬레이터 확인"
baseline-note: "전체 tests에서 36개 파일 실패. tests/ai는 변경 전에도 동일하게 4개 파일 실패(supabaseUrl 환경변수). 나머지 폴더의 실패 원인은 미확인."
---

# Phase 16 Verification

위 gaps가 해소되기 전까지 Phase 16은 `Complete (verification pending)`로 둔다.

## 2026-12-22 통합 확인 (16-03)

위 gaps의 현재 상태다. 근거는 `16-UAT.md`.

| 항목 | 상태 |
|---|---|
| Jev 실호출 분류, 미분류 차단, 승인 저장, 실패 보고 | 통과 |
| 배치 트리 드래그앤드롭 | 통과 — BUG-07 수정(2fdf844) 후 재확인 |
| 설정 문서 대화·삽입·제안 저장, 원장 | 통과 |
| 모바일 세 탭·가로 넘침·상태 유지 | 통과 — BUG-08 수정(2fdf844) 후 재확인 |
| 실제 iOS·Android 기기(키보드·안전 영역·터치 드래그) | 미확인 — Phase 20 |

**STUDIO-04 범위 충돌:** 요구사항은 계정·설정 페이지까지 포함하고 D-06은 작업 셸로 한정한다. 측정해 보니 계정·지갑·AI 설정도 360~1024px에서 가로 넘침이 없었다. 넓은 문구를 줄이지 않아도 에뮬레이션 기준으로 충족한다.

자동 검사: 16-03 지정 단위 테스트 6파일 48건 통과.
