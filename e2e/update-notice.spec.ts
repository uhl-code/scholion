// The place of the notice “Update app” in the bar (M00-07a, docs/ux/components.md).
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';
import { pretendUpdate } from './support/update-notice.ts';

for (const width of [320, 360, 600, 820]) {
  test(`PLT-05 the notice moves nothing in a window of ${String(width)} px, and fits with text twice as large`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    const arrive = await pretendUpdate(page);
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');
    const bar = page.getByRole('banner');
    const heading = page.getByRole('main').getByRole('heading', { level: 1 });
    const places = async () => [await bar.boundingBox(), await heading.boundingBox()];

    const real = ['English', 'Deutsch'];
    // Longer than any language of the app: their words may need a second line, but stay whole.
    const languages = [...real, 'Test: right to left', 'Test: longer text'];
    const before = new Map<string, unknown>();
    for (const language of languages) {
      if (language !== 'English') await chooseLanguage(page, language);
      before.set(language, await places());
    }
    await arrive();
    const [notice, choice] = [bar.getByRole('button').first(), bar.getByRole('button').last()];
    await expect(bar.getByRole('button')).toHaveCount(2);

    for (const language of languages.toReversed()) {
      await chooseLanguage(page, language);
      if (real.includes(language)) expect(await places(), language).toEqual(before.get(language));
      for (const fontSize of ['200%', '100%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        const label = `${language}, text at ${fontSize}`;
        const [first, second] = [await notice.boundingBox(), await choice.boundingBox()];
        if (first === null || second === null) throw new Error('a button without a place');
        for (const { x, width: wide } of [first, second]) {
          expect(x, label).toBeGreaterThanOrEqual(0);
          expect(x + wide, label).toBeLessThanOrEqual(width);
        }
        // Beside each other or below, never one on the other.
        expect(
          first.x + first.width <= second.x ||
            second.x + second.width <= first.x ||
            first.y + first.height <= second.y,
          label,
        ).toBe(true);
        // One line: words would break in a button that is as narrow as the room left to it.
        expect(first.height, label).toBeLessThanOrEqual(fontSize === '200%' ? 88 : 44);
      }
    }
  });
}
