'use client';

import { useSyncExternalStore } from 'react';
import { MOBILE_MEDIA_QUERY } from '@/components/studio/workspace/mobile-pane-state';

/** Below lg, or any device whose main pointer cannot hover: row buttons revealed on hover are unreachable. */
export const TOUCH_UI_QUERY = `${MOBILE_MEDIA_QUERY}, (hover: none)`;

const subscribe = (onChange: () => void) => {
  const mql = window.matchMedia(TOUCH_UI_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
};
const snapshot = () => window.matchMedia(TOUCH_UI_QUERY).matches;
// SSR / first hydration render: desktop, like StudioWorkspace.
const serverSnapshot = () => false;

export const useTouchUi = () => useSyncExternalStore(subscribe, snapshot, serverSnapshot);
