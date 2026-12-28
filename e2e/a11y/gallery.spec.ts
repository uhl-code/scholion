import { expectNoAxeViolations } from '../support/axe.ts';
import { component, openGallery, specimen } from '../support/gallery.ts';
import { chooseLanguage, expectLanguage } from '../support/language.ts';
import { expectShown } from '../support/shown.ts';
import { expect, test } from '../support/test.ts';
import { showTheme, THEMES } from '../support/themes.ts';

for (const [name, theme] of THEMES) {
  test(`A11Y-01 axe finds no violations in the gallery: ${name}`, async ({ page, viewport }) => {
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
  });
}
