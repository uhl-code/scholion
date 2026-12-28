import { expect, type Locator } from '@playwright/test';

/**
 * Waits until a list, a menu or a tooltip has its place and has faded in. Its opacity alone does not
 * say so: it is still full for a moment while React Aria hides the element by other means until it
 * has found the place, and only then does the fade begin.
 */
export async function expectShown(layer: Locator): Promise<void> {
  await expect
    .poll(() =>
      layer.evaluate((element: HTMLElement) => ({
        // What React Aria writes on the element while it looks for the place, and while it enters.
        isHidden: element.style.opacity !== '' || 'entering' in element.dataset,
        isMoving: element.getAnimations().length > 0,
        opacity: getComputedStyle(element).opacity,
      })),
    )
    .toEqual({ isHidden: false, isMoving: false, opacity: '1' });
}
