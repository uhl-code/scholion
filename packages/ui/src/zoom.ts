import { useSyncExternalStore } from 'react';

function onZoom(tell: () => void) {
  const view = window.visualViewport;
  view?.addEventListener('resize', tell);
  return () => view?.removeEventListener('resize', tell);
}

/** Two fingers leave hardly ever exactly the size they found. */
export const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

/**
 * Whether two fingers have enlarged the page. One finger then moves the part of it that shows, and
 * nothing may take that from it.
 */
export const useIsZoomed = () => useSyncExternalStore(onZoom, isZoomed);
