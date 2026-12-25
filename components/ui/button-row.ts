/**
 * 같은 급의 버튼 여러 개를 같은 너비·높이로 나란히 놓는 컨테이너.
 * 버튼 수가 몇 개든 가장 긴 글자에 맞춘 같은 너비로 나뉘고, 아주 좁은 화면(360px 미만)에서는 세로로 쌓인다.
 * 자리가 모자라면 글자가 잘리지 않고 버튼 안에서 줄을 바꾼다.
 */
export const BUTTON_ROW =
  'grid w-fit max-w-full gap-2 min-[360px]:auto-cols-fr min-[360px]:grid-flow-col *:h-auto *:min-h-11 *:w-full *:justify-center *:px-2 *:py-0.5 *:text-center *:leading-tight *:whitespace-normal sm:*:px-4';
