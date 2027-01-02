import { expectNoAxeViolations } from '../support/axe.ts';
import { component, openGallery, specimen, toastIn, toasts } from '../support/gallery.ts';
import { chooseLanguage, expectLanguage } from '../support/language.ts';
import { ONE_ENGINE } from '../support/projects.ts';
import { expectOpen, expectShown, openDialog } from '../support/shown.ts';
import { expect, test } from '../support/test.ts';
import { showTheme, type ThemeName, THEMES } from '../support/themes.ts';

/**
 * The gallery takes longer than all views together. In every engine it is checked in the light, for
 * roles and names, and in forced colours, which each browser resolves by itself. The other themes
 * take their colours and widths from the same tokens everywhere (docs/tech/quality.md).
 */
const IN_EVERY_ENGINE: readonly ThemeName[] = ['light', 'forced colours'];
const engines = (theme: ThemeName): { tag?: string } =>
  IN_EVERY_ENGINE.includes(theme) ? {} : { tag: ONE_ENGINE };

for (const [name, theme] of THEMES) {
  test(
    `A11Y-01 axe finds no violations in the gallery: ${name}`,
    engines(name),
    async ({ page, viewport }) => {
      // The whole gallery fits: in a page that has scrolled, axe takes the part of a button below the
      // bar for all of it.
      await page.setViewportSize({ width: viewport?.width ?? 1280, height: 8000 });
      // Nothing here depends on motion. In a page this tall the turning sign of the button that loads
      // costs WebKit half a second per step, because the trace takes a picture whenever something moves.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openGallery(page);
      await showTheme(page, theme);
      await expectNoAxeViolations(page);

      await page.keyboard.press('Tab');
      await specimen(component(page, 'IconButton'), 'Action', 'default').focus();
      // Faded in: before that, its text has the contrast of the moment.
      const tooltip = page.getByRole('tooltip', { includeHidden: true });
      await expectShown(tooltip);
      await expectNoAxeViolations(page);

      await chooseLanguage(page, 'Test: right to left');
      await expectLanguage(page, 'ar-XB', 'rtl');
      await expect(tooltip).toHaveCount(0);
      await expectNoAxeViolations(page);
    },
  );

  test(
    `A11Y-01 axe finds no violations in the open lists and the toast of the gallery: ${name}`,
    engines(name),
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openGallery(page);
      await showTheme(page, theme);
      await chooseLanguage(page, 'Test: right to left');
      await expectLanguage(page, 'ar-XB', 'rtl');
      for (const [name, group] of [
        ['Menu', 'In use'],
        ['Select', 'Beside other actions'],
        ['Select', 'In a form'],
      ] as const) {
        const part = component(page, name).getByRole('group', { name: group });
        await part.getByRole('button').first().press('Enter');
        await expectShown(page.getByRole('dialog'));
        await expectNoAxeViolations(page);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }

      const inUse = component(page, 'Toast').getByRole('group', { name: 'In use' });
      await inUse.getByRole('button').last().press('Enter');
      // It stays for as long as it has the focus.
      await page.keyboard.press('F6');
      await expect(toasts(page).getByRole('button')).toBeFocused();
      await expectShown(toastIn(page));
      await expectNoAxeViolations(page);
    },
  );

  test(
    `A11Y-01 axe finds no violations in the open dialogs of the gallery: ${name}`,
    engines(name),
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openGallery(page);
      await showTheme(page, theme);
      for (const direction of ['ltr', 'rtl'] as const) {
        if (direction === 'rtl') {
          await chooseLanguage(page, 'Test: right to left');
          await expectLanguage(page, 'ar-XB', direction);
        }
        for (const button of await component(page, 'Dialog').getByRole('button').all()) {
          await button.press('Enter');
          await expectOpen(openDialog(page));
          await expectNoAxeViolations(page);
          await page.keyboard.press('Escape');
          await expect(openDialog(page)).toHaveCount(0);
        }
      }
    },
  );
}
