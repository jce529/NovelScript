// Phase 10 BUG-02: only the action that finished last speaks, and focus never falls to <body>.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

const hook = vi.hoisted(() => ({ state: [] as unknown[], cursor: 0, refs: [] as { current: unknown }[], refCursor: 0, actions: [] as ((prev: unknown, data: FormData) => Promise<unknown>)[], effects: [] as (() => unknown)[] }));
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect: (effect: () => unknown) => { hook.effects.push(effect); },
  useRef: (initial: unknown) => (hook.refs[hook.refCursor++] ??= { current: initial }),
  useState: (initial: unknown) => {
    const index = hook.cursor++;
    if (index >= hook.state.length) hook.state[index] = initial;
    return [hook.state[index], (value: unknown) => { hook.state[index] = value; }];
  },
  useActionState: (action: (prev: unknown, data: FormData) => Promise<unknown>, initial: unknown) => { hook.actions.push(action); return [initial, action, false]; },
}));
const server = vi.hoisted(() => ({ register: vi.fn(), recheck: vi.fn(), remove: vi.fn() }));
vi.mock('@/app/studio/settings/ai-providers/actions', () => ({ registerByokKeyAction: server.register, recheckByokKeyAction: server.recheck, deleteByokKeyAction: server.remove }));
import ByokKeyCards, { type ByokCardData } from '@/app/studio/settings/ai-providers/ByokKeyCards';

type El = ReactElement<Record<string, unknown>>;
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((child) => walk(child, out));
  else if (node && typeof node === 'object' && 'props' in node) { out.push(node as El); walk((node as El).props.children, out); }
  return out;
}
const card = (registered: boolean): ByokCardData => ({
  providerId: 'openai', label: 'OpenAI', deleteImpact: { modelCount: 2, defaultReplacementNotice: null },
  registered: registered ? { maskedHint: '••••1234', status: 'connected', registeredAtLabel: '2026. 12. 22.', modelCount: 2 } : null,
});
function render(registered: boolean) {
  Object.assign(hook, { cursor: 0, refCursor: 0, actions: [], effects: [] });
  const provider = walk(ByokKeyCards({ cards: [card(registered)] })).find((el) => typeof el.type === 'function')!;
  const elements = walk((provider.type as (props: unknown) => unknown)(provider.props));
  const spoken = (role: string) => elements.filter((el) => el.props.role === role).map((el) => el.props.children).filter((child) => typeof child === 'string');
  return { elements, status: spoken('status'), alert: spoken('alert') };
}
const run = (index: 0 | 1 | 2) => hook.actions[index]({}, new FormData());

describe('ByokKeyCards feedback', () => {
  beforeEach(() => { hook.state = []; hook.refs = []; vi.unstubAllGlobals(); });

  it('register success shows on the registered card and delete replaces it, default change included', async () => {
    server.register.mockResolvedValue({ ok: true, message: '등록했어요' });
    server.remove.mockResolvedValue({ ok: true, message: '삭제했어요. 기본 모델이 바뀌었어요.' });
    expect(render(false)).toMatchObject({ status: [], alert: [] });
    await run(0);
    expect(render(true).status).toEqual(['등록했어요']);
    await run(2);
    expect(render(false).status).toEqual(['삭제했어요. 기본 모델이 바뀌었어요.']);
  });

  it('an old recheck error does not come back after deleting and registering again', async () => {
    server.recheck.mockResolvedValue({ ok: false, message: '확인 실패' });
    render(true);
    await run(1);
    expect(render(true)).toMatchObject({ status: [], alert: ['확인 실패'] });
    await run(2);
    render(false);
    await run(0);
    expect(render(true)).toMatchObject({ status: ['등록했어요'], alert: [] });
  });

  it('registration failure stays next to the input as an alert', async () => {
    server.register.mockResolvedValue({ ok: false, message: '유효하지 않은 키예요' });
    render(false);
    await run(0);
    const view = render(false);
    expect(view.alert).toEqual(['유효하지 않은 키예요']);
    expect(view.elements.find((el) => el.props.name === 'apiKey')!.props['aria-describedby']).toBe('openai-error');
  });

  it('moves dropped focus once: recheck button after register, key input after delete, never away from a control in use', async () => {
    const body = {};
    const document = { body, activeElement: body as unknown };
    vi.stubGlobal('document', document);
    const focusAfter = (registered: boolean) => {
      const view = render(registered);
      const focus = vi.fn();
      const target = view.elements.find((el) => registered ? el.props['aria-label'] === 'OpenAI 다시 확인' : el.props.name === 'apiKey')!;
      (target.props.ref as { current: unknown }).current = { focus, form: { reset: vi.fn() } };
      hook.effects.at(-1)!();
      hook.effects.at(-1)!();
      return focus;
    };
    server.register.mockResolvedValue({ ok: true, message: '등록했어요' });
    render(false);
    await run(0);
    expect(focusAfter(false)).not.toHaveBeenCalled(); // the refreshed card has not arrived yet
    expect(focusAfter(true)).toHaveBeenCalledTimes(1);
    await run(2);
    expect(focusAfter(false)).toHaveBeenCalledTimes(1);
    await run(0);
    document.activeElement = { closest: () => null };
    expect(focusAfter(true)).not.toHaveBeenCalled();
  });
});
