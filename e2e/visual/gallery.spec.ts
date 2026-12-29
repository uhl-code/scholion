// Every component in every state (docs/ux/components.md#gallery-and-visual-regression), a screen for
// each, so that a new component leaves the baselines of the others alone.
import type { Locator, Page } from '@playwright/test';
import { component, GALLERY, openGallery, toastIn, toasts } from '../support/gallery.ts';
import { expectLanguage, rememberLanguage } from '../support/language.ts';
import { expectOpen, expectShown, openDialog } from '../support/shown.ts';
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
  ['Dialog', 'dialog'],
  ['Toast', 'toast'],
  ['EmptyState', 'empty-state'],
  ['AppMark', 'app-mark'],
] as const;

async function expectComponents(page: Page, variant: string): Promise<void> {
  // A component without a line above would never be compared.
  await expect(page.getByRole('main').getByRole('region')).toHaveCount(COMPONENTS.length);
  // In forced colours Chromium draws text on a plate, but no longer once it has taken a picture of
  // more than the window. So the window is as high as the page there.
  const viewportOnly = variant === 'forced-colours';
  if (viewportOnly) {
    const [width, height] = await page.evaluate(() => [
      document.documentElement.clientWidth,
      document.documentElement.scrollHeight,
    ]);
    await page.setViewportSize({ width, height });
  }
  for (const [name, file] of COMPONENTS) {
    const part = component(page, name);
    await expectScreen(page, `gallery-${file}-${variant}`, { part, viewportOnly });
  }
}

/**
 * Presses Enter on a control once the page has come to rest. WebKit scrolls to a focus a moment later,
 * and then to whatever has it by that time: for a dialog that opens at once, the page behind moves.
 */
async function pressAtRest(page: Page, control: Locator): Promise<void> {
  await control.focus();
  await page.evaluate(
    () => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))),
  );
  await page.keyboard.press('Enter');
}

const showLargeText = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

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
  await showLargeText(page);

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
  await pressAtRest(page, part.getByRole('button', { name: 'More actions' }));
  const list = page.getByRole('dialog');
  await expect(list.getByRole('menuitem', { name: 'Duplicate' })).toBeFocused();

  await expectScreen(page, 'gallery-menu-open', { viewportOnly: true });
});

test('M00-06d a toast matches its screen', async ({ page }) => {
  await openGallery(page);
  const buttons = component(page, 'Toast').getByRole('group', { name: 'In use' });
  await buttons.scrollIntoViewIfNeeded();
  await pressAtRest(page, buttons.getByRole('button', { name: 'Save a copy' }));
  // It stays for as long as it has the focus.
  await page.keyboard.press('F6');
  await expect(toasts(page).getByRole('button', { name: 'Try again' })).toBeFocused();
  await expectShown(toastIn(page));

  await expectScreen(page, 'gallery-toast-open', { viewportOnly: true });
});

const EACH = ['question', 'form', 'long text'] as const;

// Each kind in the light; what a theme, a direction or large text changes shows in the form. On a
// phone it is a sheet with a handle, on a tablet the dialog of a desktop with the controls of a finger.
for (const [variant, devices, dialogs] of [
  ['light', ['phone', 'tablet', 'desktop'], EACH],
  ['dark', ['phone', 'desktop'], ['form']],
  ['high contrast', ['desktop'], ['form']],
  ['high contrast, dark', ['desktop'], ['form']],
  ['forced colours', ['phone', 'desktop'], ['form']],
  ['reading room', ['desktop'], ['form']],
  ['ar-XB', ['phone', 'desktop'], ['form']],
  ['large text', ['phone'], ['form']],
] as const) {
  test(`M00-06c open dialogs match their screens: ${variant}`, async ({ page }, { project }) => {
    if (!devices.some((device) => project.name.endsWith(device))) return;
    if (variant === 'ar-XB') await rememberLanguage(page, variant);
    await page.goto(GALLERY);
    await expectLanguage(
      page,
      variant === 'ar-XB' ? variant : 'en',
      variant === 'ar-XB' ? 'rtl' : 'ltr',
    );
    const theme = THEMES.find(([name]) => name === variant);
    if (theme !== undefined) await showTheme(page, theme[1]);
    if (variant === 'large text') await showLargeText(page);
    const buttons = component(page, 'Dialog').getByRole('button');
    await buttons.last().scrollIntoViewIfNeeded();
    for (const dialog of dialogs) {
      // In the order of the gallery.
      await pressAtRest(page, buttons.nth(EACH.indexOf(dialog)));
      await expectOpen(openDialog(page));
      const file = `gallery-dialog-${dialog}-${variant}`.toLowerCase().replaceAll(/\W+/g, '-');
      await expectScreen(page, file, { viewportOnly: true });
      await page.keyboard.press('Escape');
      await expect(openDialog(page)).toHaveCount(0);
    }
  });
}
