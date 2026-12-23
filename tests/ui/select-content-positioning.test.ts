import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { SelectContent } from '@/components/ui/select';

type Props = Record<string, unknown> & { children: ReactElement<Props> };

/** Portal > Positioner > Popup: read the props SelectContent really hands to base-ui. */
function render(props: Parameters<typeof SelectContent>[0] = {}) {
  const portal = SelectContent(props) as ReactElement<Props>;
  const positioner = portal.props.children;
  return { positioner: positioner.props, popup: positioner.props.children.props };
}

describe('공용 Select 팝업 위치 (Phase 2 BUG-05)', () => {
  it('기본값이 alignItemWithTrigger=false라 스크롤·리사이즈 때 트리거를 따라간다', () => {
    const { positioner, popup } = render();
    // undefined would fall back to base-ui's own default (true), which turns anchor tracking off.
    expect(positioner.alignItemWithTrigger).toBe(false);
    expect(popup['data-align-trigger']).toBe(false);
    expect(positioner.side).toBe('bottom');
  });

  it('명시적으로 true를 주면 positioner와 data 속성에 그대로 전달된다', () => {
    const { positioner, popup } = render({ alignItemWithTrigger: true });
    expect(positioner.alignItemWithTrigger).toBe(true);
    expect(popup['data-align-trigger']).toBe(true);
  });
});
