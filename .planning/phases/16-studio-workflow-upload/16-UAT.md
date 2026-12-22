---
status: complete
phase: 16-studio-workflow-upload
source: [16-SUMMARY.md, 16-VERIFICATION.md]
started: 2026-10-02T03:00:00.000Z
updated: 2026-12-22T13:00:00.000Z
---

## Current Test

[2026-12-22 16-03 통합 확인: BUG-07·08 수정 후 7·8번 재확인 완료. 실제 터치 기기는 Phase 20]

## Tests

### 1. 계정 페이지 BYOK 연결 상태 요약 (STUDIO-01)
expected: /account(작가)에 OpenAI·Anthropic·Gemini 연결 상태와 키 끝 4자리 요약이 보이고 설정 페이지 링크가 동작한다.
result: PASS (2026-10-02) — "내 API 키" 섹션에 OpenAI "등록 안 됨", Anthropic "등록 안 됨", Gemini "연결됨 · •••• g5bg" 표시, "관리하기" 링크가 /studio/settings/ai-providers로 이동하고 페이지 정상 렌더링.

### 2. 설정 문서 페이지에서 AI 대화 (STUDIO-02)
expected: 설정 문서(KB 노드) 페이지에 AI 패널이 보이고, 메시지를 보내면 실제 응답이 오며 원장에 reason `kb:<nodeId>`로 차감이 기록된다.
result: PASS (2026-10-02) — 설정 문서(UAT인물A) 페이지에 AI 어시스턴트 패널 표시, 실제 Gemini 응답 수신(첫 시도 503 후 재시도 성공), 원장에 reason `kb:dd0eeb32-…`, delta -4, reference_type `ai_generation` 기록 확인.

### 3. 설정 문서에서 초안 삽입·문서 제안 저장 (STUDIO-02)
expected: 설정 문서 AI 응답의 "본문에 삽입하기"가 문서에 반영되고, 문서 제안은 저장 확인 모달을 거쳐 저장된다(회차 화면과 동일).
result: PASS (2026-12-22, 2026-10-02 partial에서 갱신)
reported: "문서 제안 → '문서로 저장하기' → 저장 확인 모달(추천 폴더/템플릿, 폴더·템플릿 변경, 저장)은 설정 문서 페이지에서도 동일하게 뜸. 같은 이름 문서가 이미 있어 '이미 같은 이름의 파일/폴더가 있어요. 다른 이름을 사용해주세요.' 오류로 정상 차단(조용한 대체 없음). 이름이 다른 문서로 저장 성공 및 '본문에 삽입하기'는 Gemini 503 지속으로 미확인."
retest: "2026-12-22 서비스 키 Gemini 3.5 Flash, 공유 DB. 본문 삽입: `UAT대화문서`에서 두 문장 초안 요청 → '본문에 삽입하기' → 커서 위치에 초안만 들어감 → 문서 저장 후 DB content 끝부분 일치. 제안 저장: 같은 화면의 `UAT강서한` 제안을 모달을 거쳐 저장(이름이 겹치지 않는 문서), DB 생성 확인. 회차 화면도 동일(`UAT 회차` 초안 삽입·저장, `UAT등대` 제안을 재생성 없이 저장). 별도 결함 1건은 아래 Gaps(응답 표식 파싱)."

### 4. 파일 업로드 — 저장 방식 (STUDIO-03)
expected: 업로드 다이얼로그에서 md/txt를 "저장"으로 올리면 선택한 폴더에 문서가 생성되고 성공 안내가 뜬다.
result: PASS (2026-10-02) — "설정 문서로 저장" 모드에서 md·txt 2개 선택 → "2개 저장" → 토스트 "2개 문서를 인물 폴더에 저장했어요." DB에서 UAT업로드인물(42자)/UAT업로드인물B(26자)가 category=인물, parent=인물 폴더로 생성됨(내용 길이 일치).

### 5. 파일 업로드 — 대화 첨부 방식 (STUDIO-03)
expected: "대화 첨부"로 올린 파일이 저장되지 않고 AI 대화 컨텍스트로만 쓰인다(응답에 파일 내용이 반영됨).
result: PASS (2026-12-22, 2026-10-02 blocked에서 갱신)
reason: "첨부 단계는 확인(칩 표시, '1개 파일을 이번 대화에 첨부했어요.' 안내, 저장 안 됨). 응답에 파일 내용이 반영되는지는 Gemini 503이 계속되어 확인 못함. 다른 서비스 키 모델(Claude Haiku)로 바꿔 재시도했으나 '다시 시도'가 동일 요청을 재전송해 Gemini 로그만 남음."
retest: "2026-12-22 `UAT첨부_강서한.txt`를 '이번 대화에만 첨부' → 칩과 '1개 파일을 이번 대화에 첨부했어요.' 표시. 응답에 첨부에만 있는 사실이 반영됨(왼쪽 소매 단추를 세 번 셈, 물미나루, 푸른쥐 일곱째, 남서쪽만 가리키는 청동 나침반). 첨부 파일 이름의 문서는 생기지 않음(DB)."

### 6. 파일 업로드 — AI 자동 분류와 승인 저장 (STUDIO-03)
expected: "AI 자동 분류"가 파일을 카테고리 트리에 배치 제안하고(저장 없음), 승인하면 제안대로 저장되며, 미분류·폴더 변경 시 실패가 보고된다.
result: PASS (2026-10-02, 실패 보고 경로는 미확인) — 인물/장소/사건 성격의 md 3개를 올리자 Jev가 한서진_인물→인물/서브인물, 안개항구_장소→장소, 대화재_사건→사건으로 배치 제안, 트리·"모든 문서가 배치됐어요" 표시, 승인 전 저장 없음. "승인하고 3개 저장" → 토스트 "3개 문서를 승인한 위치에 저장했어요." DB에서 3개 모두 제안한 폴더·카테고리로 생성됨. 미분류/폴더 변경 시 실패 보고는 시도하지 않음.
retest: "2026-12-22 실패 경로 PASS. 합성 파일 3개 중 1개가 미분류 → 승인 버튼 비활성. 승인 전 DB 0건. 배치한 폴더를 삭제한 뒤 승인 → 2개 저장, 1개는 '문서를 넣을 수 없는 폴더예요.'로 보고되고 목록에 남음, 다른 폴더에 저장되지 않음(DB)."

### 7. 배치 트리 드래그앤드롭 수정 (STUDIO-03)
expected: PlacementTree에서 파일을 다른 카테고리/폴더로 드래그(데스크탑 마우스, 모바일 터치 핸들)해 배치를 수정할 수 있다.
result: partial (2026-12-22) — BUG-07 수정(2fdf844) 후 데스크톱 폭·375px 마우스 드롭 PASS, 폴더 영역 전체가 놓는 자리. 실기기 터치만 미확인(Phase 20)
reported: "인앱 브라우저에서 실제 마우스 드래그(left_click_drag)로 사건→미분류 트레이→사건→세력 폴더 이동이 모두 반영되고 이동한 파일에 '수정됨' 표시가 붙음. 승인 전 저장 없음(취소 후 DB에 DnD* 문서 0건). 이전 'skipped'의 원인은 합성 이벤트가 아니라 인앱 브라우저가 약 2초마다·도구 조작마다 visibilitychange를 발생시키고 dnd-kit(Pointer/KeyboardSensor)이 이를 드래그 취소로 처리하기 때문(Dragging was cancelled 안내). 테스트 세션에서만 visibilitychange 전파를 막으면 드래그 완료. 관찰: 자동화 드래그가 의도한 행의 한 칸 위 폴더에 떨어짐(아이템 목표→세력, 세력 목표→미분류/사건) — 도구 좌표 오차인지 collision 문제인지 사람 확인 필요. 모바일 터치 핸들(TouchSensor delay 150ms)은 실기기에서 확인 필요."

### 8. 모바일 세로 화면 사용성 (STUDIO-04)
expected: 1024px 미만에서 "설정집·회차 / 집필 / AI" 세 탭으로 전환되고 가로 스크롤이 없으며, 탭을 옮겨도 입력과 응답 대기가 유지된다. (2026-10-02 기대값이던 접이식 사이드바는 D-06 개정으로 폐기)
result: PASS (2026-12-22, BUG-08 수정 2fdf844 후 재확인)
retest: "2026-12-22 에뮬레이션, 공유 DB. 계정·지갑·AI 설정·작품 홈·회차 목록·회차·설정 문서 7화면을 360/390/768/1023/1024px에서 측정해 가로 넘침 0, 하단 탭은 1023px까지 표시·1024px에서 숨김(계정·AI 설정은 375px도 확인). AI 응답 대기 중 탭을 6번 옮겨도 응답 1건, ai_usage +1. 초안 삽입 → 집필 탭으로 이동, 커서 위치에 34자만 추가(저장 안 함). 업로드 창은 inert 밖에 뜨고 가로 넘침 없음, 닫으면 포커스가 '파일 업로드'로 복귀."
history: (2026-10-02, 375px 에뮬레이션, 구 접이식 기준 PASS) — 사이드바가 "버그 재현용 작품 · 문서 목록 / 열기" 접이식으로 동작, 가로 오버플로 없음(scrollWidth 375), AI 패널이 에디터 아래로 세로 스택, 업로드 다이얼로그 폭 343px·overflow-y auto. 실제 기기 터치는 미확인.

## Summary

total: 8
passed: 7
issues: 0
pending: 0
skipped: 0
blocked: 0
partial: 1

## Gaps

- truth: "AI 패널의 '토큰이 모두 소진됐어요 / 남은 토큰 범위까지만 응답했어요' 안내는 지갑 잔액이 소진됐을 때만 나타난다."
  status: fixed  # 17-01에서 잔액 소진과 요청당 상한을 구분하는 cappedReason 도입(lib/ai/chat-result.ts)
  reason: "잔액 10954인데도 응답이 요청당 출력 상한(PER_REQUEST_MAX_OUTPUT_TOKENS=2048)에서 잘리면 해당 배너와 토스트 '보유 토큰을 모두 사용해서 여기까지만 응답했어요.'가 표시됨. 원인: lib/ai/chat.ts:109, lib/ai/document-plan.ts:82·87의 wasCapped = (finishReason === 'max_tokens')가 잔액 캡과 요청당 상한(또는 thinking 토큰 소진)을 구분하지 않음. Phase 16 신규 코드 경로가 아니라 Phase 4/8 기존 동작이 설정 문서 AI에서도 드러남."
  severity: minor
  test: 2
  artifacts: [lib/ai/chat.ts, lib/ai/document-plan.ts, lib/ai/paid-generation.ts]
  missing: ["잔액 캡으로 잘린 경우와 요청당 상한으로 잘린 경우를 구분해 문구를 달리하거나, 잔액이 충분하면 '소진' 문구를 쓰지 않음"]

- truth: "파일 업로드 다이얼로그가 콘솔 경고 없이 동작한다."
  status: fixed
  reason: "(2026-10-08 수정: 저장 폴더 Select value를 selectedFolderId ?? null로 넘겨 처음부터 제어형으로 통일, UploadFilesDialog·QuickAddDialog. 수정 전 코드에서는 다이얼로그를 열 때 경고가 재현되고, 수정 후에는 사라짐을 브라우저 콘솔로 대조 확인. 원인은 템플릿 종류가 아니라 저장 폴더 Select — 폴더 로드 전 selectedFolderId가 undefined.) 개발 서버 콘솔에 'Base UI: A component is changing the uncontrolled value state of Select to be controlled.' 경고가 반복되고 Next 오버레이에 '1 Issue' 배지가 뜸. 업로드 다이얼로그의 템플릿 종류/저장 폴더 Select가 value를 undefined에서 값으로 바꿔 쓰는 것으로 추정(UploadFilesDialog.tsx). 동작에는 영향 없음."
  severity: cosmetic
  test: 4
  artifacts: [app/studio/[workId]/chapters/[chapterId]/ai-panel/UploadFilesDialog.tsx]
  missing: ["Select를 처음부터 controlled(빈 문자열/null 초기값)로 통일"]

- truth: "업로드 다이얼로그의 파일 선택 UI가 스타일된 버튼으로만 보인다."
  status: fixed  # BUG-01, 네이티브 입력을 숨기고 버튼이 선택창을 연다. 2026-12-22 화면 확인
  reason: "AI 자동 분류 화면 스크린샷에서 '파일 선택 선택된 파일 없음', '또는 폴더째 선택 선택된 파일 없음'처럼 브라우저 기본 파일 입력 문구가 라벨과 함께 노출됨(sr-only 입력의 기본 문구가 접근성 텍스트로 섞여 보이는지, 실제 시각 노출인지는 추가 확인 필요)."
  severity: cosmetic
  test: 6
  artifacts: [app/studio/[workId]/chapters/[chapterId]/ai-panel/UploadFilesDialog.tsx]
  missing: ["파일 입력 기본 문구가 시각적으로 보이지 않는지 확인하고 숨김 처리"]

- truth: "Gemini 서비스 503(고수요)일 때 사용자가 다른 모델로 바로 재시도할 수 있다."
  status: fixed  # BUG-02, 17-04
  reason: "'다시 시도'는 직전 요청(Gemini)을 그대로 재전송한다. 이번 UAT 중 Gemini 503이 길게 이어졌고, 모델 드롭다운을 Claude Haiku로 바꾼 뒤 '다시 시도'를 눌러도 Gemini 호출만 반복됨(서버 로그). 모델 변경이 재시도에 반영되는지는 추가 확인 필요."
  severity: minor
  test: 5
  artifacts: [app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanel.tsx]
  missing: ["재시도 시 현재 선택된 모델을 사용하거나, 장애 시 모델 변경 안내"]

- truth: "'본문에 삽입하기'는 AI가 쓴 본문 초안만 넣는다."
  status: fixed
  reason: "(코드 수정 0cd1fb9, 회귀 테스트 11건·unit 전체 통과. master 병합 03e75b1 뒤 브라우저 확인 PASS.) (2026-12-22) 초안과 문서 제안을 한 번에 요청하자 모델이 답변 문장 안에서 [DRAFT]·[DOCUMENT] 표식을 언급했고, 파서가 그 첫 [DRAFT]부터 초안으로 잡음. 말풍선 답변은 '본문 초안('에서 끊기고, 초안 칸과 삽입된 본문에 답변 문장과 '[/REPLY]', '[DRAFT]' 글자가 그대로 들어감. 저장하지 않고 되돌림. 7회 호출 중 1회 발생. 원인은 Phase 4 커밋 7982325에서 만든 parseChatResponse가 표식 위치를 보지 않는 것."
  severity: medium
  test: 3
  artifacts: [lib/ai/chat-parse.ts]
  missing: []
