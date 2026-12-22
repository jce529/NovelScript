import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

const setActivePane = vi.fn();
vi.mock('react', async (load) => ({
  ...(await load<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));
vi.mock('@/components/studio/workspace/mobile-tabs', () => ({
  studioNavDomId: (p: string) => p, studioPaneDomId: (p: string) => p,
  useStudioWorkspace: () => ({ activePane: 'tree', isMobile: true, setActivePane, pathname: '/studio/w/kb/1' }),
}));
import { StudioPane } from '@/components/studio/workspace/StudioPane';

/** Clicks an anchor the way the browser + next/link do: capture → Link preventDefault → bubble. */
function click(href: string, cancelledEarly = false) {
  const pane = StudioPane({ pane: 'tree', children: null }) as ReactElement<Record<string, (e: unknown) => void>>;
  const anchor = { href: `http://localhost${href}`, getAttribute: () => null };
  const event = {
    defaultPrevented: cancelledEarly, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
    target: { closest: (selector: string) => (selector.startsWith('a[') ? anchor : null) },
  };
  pane.props.onClickCapture(event);
  event.defaultPrevented = true;
  pane.props.onClick(event);
}

beforeEach(() => { setActivePane.mockClear(); vi.stubGlobal('window', { location: { href: 'http://localhost/studio/w/kb/1' } }); });
afterEach(() => vi.unstubAllGlobals());

describe('tapping the open document in the tree pane', () => {
  it('returns to the write tab even though next/link prevented the default', () => {
    click('/studio/w/kb/1');
    expect(setActivePane).toHaveBeenCalledWith('write');
  });
  it('leaves other documents and already cancelled clicks alone', () => {
    click('/studio/w/kb/2');
    click('/studio/w/kb/1', true);
    expect(setActivePane).not.toHaveBeenCalled();
  });
});
