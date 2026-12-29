// The gallery of the components for the specs that check it (docs/ux/components.md).
import { expect, type Locator, type Page } from '@playwright/test';
import { expectLanguage } from './language.ts';

export const GALLERY = '/dev/gallery';

export async function openGallery(page: Page): Promise<void> {
  await page.goto(GALLERY);
  await expectLanguage(page, 'en', 'ltr');
  await expect(page.getByRole('heading', { level: 1, name: 'Gallery' })).toBeVisible();
}

/** The part of the gallery that shows one component. */
export const component = (page: Page, name: string): Locator =>
  page.getByRole('region', { name, exact: true });

/** The place of the toasts in the window, which is there without one, too. */
export const toasts = (page: Page): Locator =>
  page.locator('[data-react-aria-top-layer]').getByRole('status');

/** The toast itself, which fades in and moves. */
export const toastIn = (page: Page): Locator => toasts(page).locator('[data-region] > div');

/** One control of a component: the one above this caption in this group. */
export const specimen = (
  part: Locator,
  group: string,
  caption: string,
  controls = 'button, a',
): Locator =>
  part
    .getByRole('group', { name: group, exact: true })
    .locator('div')
    .filter({ has: part.page().locator(`> span:text-is("${caption}")`) })
    .locator(controls);

/** All that a state may change about a control. */
export const look = (control: Locator) =>
  control.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.color,
      background: `${style.backgroundColor} ${style.backgroundImage}`,
      // Forced colours give even a border of no width a colour, another one under the pointer.
      border:
        style.borderTopWidth === '0px'
          ? 'none'
          : `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
      outline:
        style.outlineStyle === 'none' || style.outlineWidth === '0px'
          ? 'none'
          : `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor} ${style.outlineOffset}`,
      line: style.textDecorationLine,
      moved: style.translate,
    };
  });
