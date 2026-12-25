export type OrderSaveResult = { ok: boolean; error?: string };

export const ORDER_SAVE_FAILED = '회차 순서를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';

/**
 * 끌어 놓은 순서를 저장하고, 실패하면 마지막으로 저장된 순서로 되돌린다.
 * 저장할 때마다 전체 순서를 보내므로, 뒤에 새 순서를 보냈다면 앞 요청의 실패는 무시하고 마지막 결과만 따른다.
 */
export function createOrderSaver<T>(
  initial: T[],
  save: (order: T[]) => Promise<OrderSaveResult>,
  onFailure: (savedOrder: T[], message: string) => void,
): (order: T[]) => Promise<void> {
  let saved = initial;
  let latest = 0;
  return async (order) => {
    const request = ++latest;
    // 연결이 끊기면 서버 동작 호출 자체가 실패한다.
    const result = await save(order).catch((): OrderSaveResult => ({ ok: false }));
    if (result.ok) {
      saved = order;
      return;
    }
    if (request === latest) onFailure(saved, result.error ?? ORDER_SAVE_FAILED);
  };
}
