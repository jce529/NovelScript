---
id: 16-01
title: 업로드 창 파일 입력 문구와 Select 경고 수정
fixed: 2026-12-24
files:
  - app/studio/[workId]/chapters/[chapterId]/ai-panel/UploadFilesDialog.tsx
  - tests/ai/upload-files-dialog.test.ts
---

# 16-01: 업로드 창 파일 입력 문구와 Select 경고 수정

원본: Phase 16 BUG-01 (2026-10-23 발견)

## 증상
파일 선택 영역에 브라우저 기본 입력 문구가 보였고, 저장 폴더 Select가 비제어→제어 경고를 냈다.

## 원인
두 `<input type="file">`에 숨김 처리가 없었고, 폴더를 불러오기 전 Select 값이 `undefined`였다.

## 수정
- 입력을 `sr-only`로 숨기고 버튼이 선택창을 연다.
- Select 값을 처음부터 `null`로 준다(`3b9ca0f`).

## 검증
- 단위 테스트 7건.
- 실기기(2026-12-24, Phase 20): 사용자가 Android Chrome에서 확인. 휴대폰에서 올린 파일이 설정 문서로 저장된 것을 DB에서 확인.

## 커밋
- `748941d`
- `3b9ca0f`
