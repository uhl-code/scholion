import { expect, type Page } from '@playwright/test';

/**
 * Waits for the typefaces of the app's pages. `document.fonts.ready` alone is not enough: the script
 * brings the font files after the first paint, and until then nothing is there to wait for.
 */
export async function expectFonts(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          await document.fonts.ready;
          // The stand-ins name fonts of the system and are there from the start.
          return [...document.fonts].some(({ family }) => !family.includes(' Fallback '));
        }),
      { message: 'the font files are known' },
    )
    .toBe(true);
  // Those that the page needs begin to load once they are known.
  await page.evaluate(() => document.fonts.ready);
}
