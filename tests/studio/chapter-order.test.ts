import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createOrderSaver, ORDER_SAVE_FAILED, type OrderSaveResult } from '../../lib/studio/chapter-order';

function deferred() {
  let resolve!: (result: OrderSaveResult) => void;
  const promise = new Promise<OrderSaveResult>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('createOrderSaver', () => {
  it('keeps the new order when the save succeeds', async () => {
    const onFailure = vi.fn();
    const save = vi.fn(async () => ({ ok: true }));
    await createOrderSaver(['a', 'b'], save, onFailure)(['b', 'a']);
    expect(save).toHaveBeenCalledWith(['b', 'a']);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('returns the original order and the server message when the save is refused', async () => {
    const onFailure = vi.fn();
    await createOrderSaver(['a', 'b'], async () => ({ ok: false, error: '로그인이 필요해요.' }), onFailure)(['b', 'a']);
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(['a', 'b'], '로그인이 필요해요.');
  });

  it('uses the general message when the request itself fails', async () => {
    const onFailure = vi.fn();
    await createOrderSaver(['a', 'b'], async () => { throw new Error('Failed to fetch'); }, onFailure)(['b', 'a']);
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(['a', 'b'], ORDER_SAVE_FAILED);
  });

  it('goes back to the last saved order, not the first one', async () => {
    const onFailure = vi.fn();
    const save = vi.fn<(order: string[]) => Promise<OrderSaveResult>>()
      .mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    const saveOrder = createOrderSaver(['a', 'b', 'c'], save, onFailure);
    await saveOrder(['b', 'a', 'c']);
    await saveOrder(['c', 'b', 'a']);
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(['b', 'a', 'c'], ORDER_SAVE_FAILED);
  });

  it('ignores an earlier failure once a newer order was sent', async () => {
    const onFailure = vi.fn();
    const first = deferred();
    const second = deferred();
    const save = vi.fn<(order: string[]) => Promise<OrderSaveResult>>()
      .mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const saveOrder = createOrderSaver(['a', 'b', 'c'], save, onFailure);
    const calls = [saveOrder(['b', 'a', 'c']), saveOrder(['c', 'b', 'a'])];
    first.resolve({ ok: false });
    second.resolve({ ok: true });
    await Promise.all(calls);
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('ChapterList wiring', () => {
  it('saves through the order saver and shows the failure', () => {
    const source = readFileSync('components/studio/chapter-list.tsx', 'utf8');
    expect(source).toContain('createOrderSaver(');
    expect(source).toContain('toast.error(message)');
    expect(source).toContain('void saveOrder(reordered)');
  });
});
