/** 06 BUG-02: 발행 취소 확인 문구. 소장한 독자는 발행을 취소해도 계속 읽는다(2026-12-24 결정).
 * `holderCount`가 null이면 아직 모르거나 조회에 실패한 상태라 0명으로 단정하지 않는다. */
export function unpublishNotice(holderCount: number | null): string {
  if (holderCount === 0) return '발행을 취소하면 독자에게 더 이상 보이지 않아요. 언제든 다시 발행할 수 있어요.';
  const who = holderCount === null
    ? '이미 소장한 독자가 있다면'
    : `이 회차를 소장한 독자가 ${holderCount.toLocaleString('ko-KR')}명 있어요. 이 독자들은`;
  return `${who} 발행을 취소해도 계속 읽을 수 있고, 다른 독자에게는 더 이상 보이지 않아요. 언제든 다시 발행할 수 있어요.`;
}
