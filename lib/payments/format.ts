/** KST `MM/DD HH:mm`. Client-safe. */
export function formatWalletDate(iso: string): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('month')}/${get('day')} ${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`;
}

export function chapterLabel(number: number, title: string | null): string {
  return title ? `${number}화 ${title}` : `${number}화`;
}
