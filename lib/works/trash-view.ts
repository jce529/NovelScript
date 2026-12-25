/** 삭제 확인 창과 휴지통의 문구. 브라우저와 서버가 함께 쓴다. */
export interface WorkDeleteSummary { chapterCount: number; holderCount: number; hasChildBranches: boolean }

export interface TrashItem {
  kind: 'work' | 'chapter';
  workId: string;
  chapterId: string | null;
  workTitle: string;
  chapterTitle: string | null;
  chapterCount: number;
  deletedAt: string;
  daysLeft: number;
}

export const HAS_CHILD_BRANCHES_NOTICE =
  '이 작품에서 갈라져 나온 작품이 있어서 삭제할 수 없어요. 갈라진 작품을 먼저 삭제해 주세요.';
const RESTORE_LINE = '30일 안에는 휴지통에서 되살릴 수 있어요.';
const count = (value: number) => value.toLocaleString('ko-KR');

export function workDeleteLines(summary: WorkDeleteSummary | null): string[] {
  if (summary?.hasChildBranches) return [HAS_CHILD_BRANCHES_NOTICE];
  return [
    summary && summary.chapterCount > 0
      ? `회차 ${count(summary.chapterCount)}개가 독자 화면에서 바로 사라져요.` : '독자 화면에서 바로 사라져요.',
    RESTORE_LINE,
    ...(!summary ? ['이미 소장한 독자가 있다면 소장한 회차를 계속 읽을 수 있어요.']
      : summary.holderCount > 0 ? [`소장한 독자 ${count(summary.holderCount)}명은 소장한 회차를 계속 읽을 수 있어요.`] : []),
  ];
}

export function chapterDeleteLines(holderCount: number | null): string[] {
  return [
    '독자 화면에서 바로 사라져요.',
    RESTORE_LINE,
    ...(holderCount === null ? ['이미 소장한 독자가 있다면 계속 읽을 수 있어요.']
      : holderCount > 0 ? [`소장한 독자 ${count(holderCount)}명은 계속 읽을 수 있어요.`] : []),
  ];
}

const MONTH_DAY = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });

export function trashTitle(item: TrashItem): string {
  return item.kind === 'work' ? item.workTitle : `${item.workTitle} · ${item.chapterTitle ?? ''}`;
}

export function trashMeta(item: TrashItem): string {
  const deleted = `${MONTH_DAY.format(new Date(item.deletedAt))}에 삭제`;
  return item.kind === 'work' ? `작품 · 회차 ${count(item.chapterCount)}개 · ${deleted}` : `회차 · ${deleted}`;
}
