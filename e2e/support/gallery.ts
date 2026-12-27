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

/** One control of a component: the one above this caption in this group. */
export const specimen = (part: Locator, group: string, caption: string): Locator =>
  part
    .getByRole('group', { name: group, exact: true })
    .locator('div')
    .filter({ has: part.page().locator(`> span:text-is("${caption}")`) })
    .locator('button, a');
