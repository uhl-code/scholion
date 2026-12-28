// Every component in every state (docs/ux/components.md#gallery-and-visual-regression), a screen for
// each, so that a new component leaves the baselines of the others alone.
import type { Page } from '@playwright/test';
import { component, GALLERY, openGallery } from '../support/gallery.ts';
import { expectLanguage, rememberLanguage } from '../support/language.ts';
import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';
import { showTheme, THEMES } from '../support/themes.ts';

const COMPONENTS = [
  ['Button', 'button'],
  ['ButtonLink', 'button-link'],
  ['IconButton', 'icon-button'],
  ['Tooltip', 'tooltip'],
  ['TextField', 'text-field'],
  ['SegmentedControl', 'segmented-control'],
  ['Select', 'select'],
  ['Menu', 'menu'],
  ['EmptyState', 'empty-state'],
  ['AppMark', 'app-mark'],
] as const;

async function expectComponents(page: Page, variant: string): Promise<void> {
  // A component without a line above would never be compared.
  await expect(page.getByRole('main').getByRole('region')).toHaveCount(COMPONENTS.length);
  for (const [name, file] of COMPONENTS) {
    await expectScreen(page, `gallery-${file}-${variant}`, { part: component(page, name) });
  }
}

// Light on every device. The size of the window changes neither a colour nor a language, so the
// desktop of each engine is enough for these; large text has the least room on a phone.
for (const [name, theme] of THEMES) {
  test(`M00-06 the gallery matches its screens: ${name}`, async ({ page, hasTouch }) => {
    if (hasTouch && name !== 'light') return;
    await openGallery(page);
    await showTheme(page, theme);

    await expectComponents(page, name.replaceAll(/\W+/g, '-'));
  });
}

for (const [language, direction] of [
  ['ar-XB', 'rtl'],
  ['en-XA', 'ltr'],
] as const) {
  test(`I18N-05 the gallery matches its screens in ${language}`, async ({ page, hasTouch }) => {
    if (hasTouch) return;
    await rememberLanguage(page, language);
    await page.goto(GALLERY);
    await expectLanguage(page, language, direction);

    await expectComponents(page, language.toLowerCase());
  });
}

test('A11Y-01 the gallery matches its screens with text at twice its size', async ({
  page,
  viewport,
}) => {
  if (viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  await expectComponents(page, 'large-text');
});

test('M00-06 a tooltip matches its screen', async ({ page, viewport, hasTouch }) => {
  if (hasTouch) return;
  // The whole gallery fits, because a tooltip closes when the page scrolls.
  await page.setViewportSize({ width: viewport?.width ?? 1280, height: 3000 });
  await openGallery(page);
  await page.keyboard.press('Tab');
  const part = component(page, 'IconButton');
  await part.getByRole('button', { name: 'Close' }).first().focus();
  await expect(page.getByRole('tooltip', { includeHidden: true })).toBeVisible();

  await expectScreen(page, 'gallery-icon-button-tooltip', { part });
});

test('M00-06a an open menu matches its screen', async ({ page }) => {
  await openGallery(page);
  const part = component(page, 'Menu').getByRole('group', { name: 'In use' });
  await part.scrollIntoViewIfNeeded();
  await part.getByRole('button', { name: 'More actions' }).press('Enter');
  const list = page.getByRole('dialog');
  await expect(list.getByRole('menuitem', { name: 'Duplicate' })).toBeFocused();

  await expectScreen(page, 'gallery-menu-open', { viewportOnly: true });
});
