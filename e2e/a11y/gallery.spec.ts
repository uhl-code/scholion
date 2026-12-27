import { expectNoAxeViolations } from '../support/axe.ts';
import { component, openGallery, specimen } from '../support/gallery.ts';
import { chooseLanguage, expectLanguage } from '../support/language.ts';
import { expect, test } from '../support/test.ts';
import { THEME_MEDIA } from '../support/themes.ts';

for (const [theme, media] of THEME_MEDIA) {
  test(`A11Y-01 axe finds no violations in the gallery: ${theme}`, async ({ page, viewport }) => {
    await page.emulateMedia(media);
    // The whole gallery fits: in a page that has scrolled, axe takes the part of a button below the
    // bar for all of it.
    await page.setViewportSize({ width: viewport?.width ?? 1280, height: 5000 });
    await openGallery(page);
    await expectNoAxeViolations(page);

    await page.keyboard.press('Tab');
    await specimen(component(page, 'IconButton'), 'Action', 'default').focus();
    await expect(page.getByRole('tooltip', { includeHidden: true })).toBeVisible();
    await expectNoAxeViolations(page);

    await chooseLanguage(page, 'Test: right to left');
    await expectLanguage(page, 'ar-XB', 'rtl');
    await expectNoAxeViolations(page);
  });
}
