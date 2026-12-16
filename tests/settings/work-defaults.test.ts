import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/settings/writer/works/actions', () => ({
  saveDefaultCommentsEnabledAction: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CommentsDefaultSwitch,
  WORK_DEFAULTS_COPY,
  WorkDefaultsList,
  createWorkDefaultsController,
} from '../../components/settings/work-defaults';

function notifier() {
  return { success: vi.fn(), error: vi.fn() };
}

describe('CommentsDefaultSwitch markup', () => {
  it('renders role=switch with 켜짐 text and checked state', () => {
    const html = renderToStaticMarkup(createElement(CommentsDefaultSwitch, { enabled: true, saving: false }));
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('켜짐');
    expect(html).not.toContain('data-disabled=""');
  });

  it('renders 꺼짐 when off', () => {
    const html = renderToStaticMarkup(createElement(CommentsDefaultSwitch, { enabled: false, saving: false }));
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('꺼짐');
  });

  it('disables the switch and shows the progress label while pending', () => {
    const html = renderToStaticMarkup(createElement(CommentsDefaultSwitch, { enabled: true, saving: true }));
    expect(html).toContain('data-disabled=""');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(WORK_DEFAULTS_COPY.saving);
  });
});

describe('WorkDefaultsList', () => {
  it('renders one li per {key,label,description,control} row', () => {
    const html = renderToStaticMarkup(
      createElement(WorkDefaultsList, {
        rows: [{ key: 'comments', label: '댓글 허용', description: '설명', control: createElement('i') }],
      }),
    );
    expect(html.match(/<li/g)).toHaveLength(1);
    expect(html).toContain('댓글 허용');
  });
});

describe('createWorkDefaultsController', () => {
  it('confirms the DB value and toasts on success', async () => {
    const notify = notifier();
    const saveAction = vi.fn(async () => ({ ok: true as const, commentsEnabled: false }));
    const c = createWorkDefaultsController({ initialEnabled: true, saveAction, notify });
    const state = await c.set(false);
    expect(saveAction).toHaveBeenCalledWith(false);
    expect(state).toEqual({ enabled: false, saving: false });
    expect(notify.success).toHaveBeenCalledWith(WORK_DEFAULTS_COPY.saveSuccess);
  });

  it('keeps the old value while saving and ignores duplicate submits', async () => {
    const notify = notifier();
    let resolve!: (v: { ok: true; commentsEnabled: boolean }) => void;
    const saveAction = vi.fn(() => new Promise<{ ok: true; commentsEnabled: boolean }>((r) => (resolve = r)));
    const seen: Array<{ enabled: boolean; saving: boolean }> = [];
    const c = createWorkDefaultsController({ initialEnabled: true, saveAction, notify, onChange: (s) => seen.push(s) });
    const first = c.set(false);
    expect(c.getState()).toEqual({ enabled: true, saving: true });
    await c.set(false);
    expect(saveAction).toHaveBeenCalledTimes(1);
    resolve({ ok: true, commentsEnabled: false });
    await first;
    expect(c.getState()).toEqual({ enabled: false, saving: false });
  });

  it('reverts to the original value and toasts on failure result', async () => {
    const notify = notifier();
    const saveAction = vi.fn(async () => ({ ok: false as const, code: 'update_failed' as const }));
    const c = createWorkDefaultsController({ initialEnabled: true, saveAction, notify });
    const state = await c.set(false);
    expect(state).toEqual({ enabled: true, saving: false });
    expect(notify.error).toHaveBeenCalledWith(WORK_DEFAULTS_COPY.saveError);
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('reverts when the action throws', async () => {
    const notify = notifier();
    const saveAction = vi.fn(async () => {
      throw new Error('network');
    });
    const c = createWorkDefaultsController({ initialEnabled: false, saveAction, notify });
    const state = await c.set(true);
    expect(state).toEqual({ enabled: false, saving: false });
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
