import { expect, type Locator, type Page } from '@playwright/test';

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

/**
 * The dialog that is open, also while a list opened from it hides it from screen readers. Lists and
 * menus are dialogs, too, but have no heading.
 */
export const openDialog = (page: Page): Locator =>
  page
    .getByRole('dialog', { includeHidden: true })
    .or(page.getByRole('alertdialog', { includeHidden: true }))
    .filter({ has: page.getByRole('heading', { level: 2, includeHidden: true }) });

/** The same for a dialog, which does not move itself: what it lies in fades in and brings it along. */
export async function expectOpen(dialog: Locator): Promise<void> {
  await expect
    .poll(() =>
      dialog.evaluate((element) => {
        for (let around = element.parentElement; around; around = around.parentElement) {
          // On a touch screen React Aria hides it until it knows whether a keyboard comes up.
          if (around.style.opacity !== '') return 'hidden';
          if ('entering' in around.dataset) return 'entering';
          if (around.getAnimations().length > 0) return 'moving';
        }
        return 'open';
      }),
    )
    .toBe('open');
}
