// The fields and choices of packages/ui in the gallery, in real browsers (docs/ux/components.md,
// M00-06b).
import type { Locator, Page } from '@playwright/test';
import { component, look, openGallery, specimen } from './support/gallery.ts';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

const field = (page: Page, caption: string) =>
  specimen(component(page, 'TextField'), 'States', caption, 'input');
/** The segments above a caption, as they are drawn; the radio buttons in them are out of sight. */
const segments = (page: Page, caption: string, group = 'With icons') =>
  specimen(component(page, 'SegmentedControl'), group, caption, 'label');

/** What hover and press change about a segment: the ground behind its label, and a line below it. */
const ground = (segment: Locator) =>
  segment.evaluate((element) => ({
    background: getComputedStyle(element, '::before').backgroundColor,
    line: getComputedStyle(element).textDecorationLine,
  }));

for (const forcedColors of ['none', 'active'] as const) {
  const colors = forcedColors === 'none' ? 'the theme' : 'forced colours';

  test(`A11Y-02 the gallery shows the focus of fields and segments as the keyboard brings it about, in ${colors}`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    // From here on the browser counts every focus as one of the keyboard.
    await page.keyboard.press('Tab');
    for (const [name, control, held] of [
      ['a field', field(page, 'default'), field(page, 'focus')],
      ['a field with an error', field(page, 'error'), field(page, 'error, focus')],
      ['a segment', segments(page, 'default').first(), segments(page, 'focus').first()],
    ] as const) {
      const focused = await look(held);
      expect(focused.outline, name).toMatch(/^2px solid .+ 2px$/);
      expect(await look(control), name).not.toEqual(focused);
      await (name === 'a segment' ? control.getByRole('radio') : control).focus();
      await expect.poll(() => look(control), name).toEqual(focused);
    }
  });

  test(`M00-06b the gallery shows hover and press of a segment as the pointer brings them about, in ${colors}`, async ({
    page,
    hasTouch,
  }) => {
    if (hasTouch) return;
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    const other = segments(page, 'default').nth(1);
    const resting = await ground(other);
    const hovered = await ground(segments(page, 'hover').nth(1));
    const pressed = await ground(segments(page, 'pressed').nth(1));
    expect(hovered).not.toEqual(resting);
    expect(pressed).not.toEqual(resting);
    await other.hover();
    await expect.poll(() => ground(other)).toEqual(hovered);
    await page.mouse.down();
    await expect.poll(() => ground(other)).toEqual(pressed);
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect.poll(() => ground(other)).toEqual(resting);

    // The chosen one does nothing, and so it does not answer the pointer either.
    const chosen = segments(page, 'default').first();
    const chosenGround = await ground(chosen);
    await chosen.hover();
    await expect(chosen).toHaveAttribute('data-hovered', 'true');
    expect(await ground(chosen)).toEqual(chosenGround);
  });
}

for (const [language, locale, direction] of [
  ['English', 'en', 'ltr'],
  ['Test: right to left', 'ar-XB', 'rtl'],
] as const) {
  test(`A11Y-02 the arrow keys choose a segment, and Tab passes the others, from ${direction}`, async ({
    page,
  }) => {
    await openGallery(page);
    if (language !== 'English') await chooseLanguage(page, language);
    await expectLanguage(page, locale, direction);
    const [forward, back] =
      direction === 'ltr' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
    const radios = segments(page, 'default').getByRole('radio');
    const expectChosen = async (index: number) => {
      await expect(radios.nth(index)).toBeChecked();
      await expect(radios.nth(index)).toBeFocused();
    };
    await radios.first().focus();
    await expectChosen(0);
    await page.keyboard.press(forward);
    await expectChosen(1);
    await page.keyboard.press(forward);
    await expectChosen(2);
    await page.keyboard.press(back);
    await expectChosen(1);

    await page.keyboard.press('Tab');
    await expect(
      segments(page, 'default', 'Text only').getByRole('radio').first(),
      'the next control that is no held one',
    ).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expectChosen(1);
  });
}

test('M00-06b, A11Y-01 the indicator slides for 180 ms, and does not where motion is reduced', async ({
  page,
}) => {
  await openGallery(page);
  const [first, second] = [
    segments(page, 'default').first(),
    segments(page, 'default').nth(1),
  ] as const;
  /** Chooses a segment and says what moves in it in the next frame. */
  const choose = (segment: Locator) =>
    segment.evaluate(async (label) => {
      label.querySelector('input')?.click();
      const frame = () => new Promise(requestAnimationFrame);
      for (let count = 0; count < 3; count += 1) await frame();
      return label
        .getAnimations({ subtree: true })
        .map((animation) => [
          (animation as CSSTransition).transitionProperty,
          animation.effect?.getTiming().duration,
        ]);
    });
  expect(await choose(second)).toEqual([['translate', 180]]);
  // It ends on its segment, 2 px inside.
  const inside = (segment: Locator) =>
    segment.evaluate((label) => {
      const box = label.getBoundingClientRect();
      const indicator = label.querySelector(':scope > div')?.getBoundingClientRect();
      if (indicator === undefined) return undefined;
      return [indicator.left - box.left, box.right - indicator.right, indicator.top - box.top].map(
        Math.round,
      );
    });
  await expect.poll(() => inside(second)).toEqual([2, 2, 2]);
  expect(await inside(first)).toBeUndefined();

  // On its way it passes behind the labels between, which stay readable.
  const passed = await first.evaluate(async (label) => {
    const [from, over, to] = [
      ...(label.closest('[role=radiogroup]')?.querySelectorAll('label') ?? []),
    ];
    if (from === undefined || over === undefined || to === undefined) return undefined;
    const settle = async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    };
    // A point outside the window has no element.
    over.scrollIntoView({ block: 'center' });
    from.querySelector('input')?.click();
    await settle();
    for (const animation of from.getAnimations({ subtree: true })) animation.finish();
    to.querySelector('input')?.click();
    await settle();
    const [slide] = to.getAnimations({ subtree: true });
    const indicator = to.querySelector(':scope > div');
    if (slide === undefined || indicator === null) return undefined;
    slide.pause();
    const text = over.querySelector('span')?.getBoundingClientRect() ?? new DOMRect();
    const [x, y] = [text.left + text.width / 2, text.top + text.height / 2];
    for (let time = 0; time <= 180; time += 5) {
      slide.currentTime = time;
      const box = indicator.getBoundingClientRect();
      if (box.left > text.left || box.right < text.right) continue;
      const isOnTop = over.contains(document.elementFromPoint(x, y));
      slide.finish();
      return isOnTop;
    }
    return undefined;
  });
  expect(passed).toBe(true);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await choose(first)).toEqual([]);
  expect(await inside(first)).toEqual([2, 2, 2]);
  expect(await inside(second)).toBeUndefined();
});

const doiField = (page: Page) => component(page, 'TextField').getByRole('textbox', { name: 'DOI' });
const DOI_ERROR = 'This isn’t a DOI. Copy it from the article’s page.';

test('A11Y-02 a field says what is wrong when it loses the focus, and keeps what was typed', async ({
  page,
}) => {
  await openGallery(page);
  const doi = doiField(page);
  await expect(doi).toHaveAccessibleDescription('Begins with 10.');
  await doi.focus();
  await page.keyboard.type('11.1000/182');
  await expect(doi, 'not while someone is typing').not.toHaveAttribute('aria-invalid');
  await page.keyboard.press('Tab');
  await expect(doi).toHaveAttribute('aria-invalid', 'true');
  await expect(doi).toHaveAccessibleDescription(`Begins with 10. ${DOI_ERROR}`);
  await expect(doi).toHaveValue('11.1000/182');
  await expect(page.locator('[aria-live=polite]', { hasText: DOI_ERROR })).toBeVisible();

  await doi.fill('https://doi.org/10.1000/182');
  await expect(doi).not.toHaveAttribute('aria-invalid');
  await expect(page.getByText(DOI_ERROR)).toHaveCount(0);
});

test('A11Y-02 a field that was left empty finds nothing wrong, and nothing in the first letter either', async ({
  page,
}) => {
  await openGallery(page);
  const doi = doiField(page);
  await doi.focus();
  await page.keyboard.press('Tab');
  await expect(doi).not.toBeFocused();
  await expect(doi).not.toHaveAttribute('aria-invalid');
  await page.keyboard.press('Shift+Tab');
  await expect(doi).toBeFocused();
  await page.keyboard.type('1');
  await expect(doi).toHaveValue('1');
  await expect(doi).not.toHaveAttribute('aria-invalid');
});

test('M00-06b a press on the button below a field arrives, although the error of the field moves it', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const doi = doiField(page);
  const clear = component(page, 'TextField').getByRole('button', { name: 'Clear' });
  await doi.fill('abc');
  await expect(doi).toBeFocused();
  await (hasTouch ? clear.tap() : clear.click());
  await expect(doi).toHaveValue('');
  await expect(doi).not.toHaveAttribute('aria-invalid');

  // A click beside every control still brings the error, and it does move the button. A finger may
  // leave the focus in the field there.
  if (hasTouch) return;
  await doi.fill('abc');
  const before = await clear.boundingBox();
  await component(page, 'TextField').getByRole('heading', { level: 2 }).click();
  await expect(page.getByText(DOI_ERROR)).toBeVisible();
  const after = await clear.boundingBox();
  expect(after?.y ?? 0).toBeGreaterThan((before?.y ?? 0) + 10);
});

test('I18N-05 a code stays in order from right to left', async ({ page }) => {
  await openGallery(page);
  await chooseLanguage(page, 'Test: right to left');
  await expectLanguage(page, 'ar-XB', 'rtl');
  const fields = component(page, 'TextField').getByRole('textbox');
  await expect(fields.first()).toHaveCSS('direction', 'rtl');
  // The two in the gallery that hold a code: the DOI and the recovery key.
  await expect(fields.nth(-2)).toHaveCSS('direction', 'ltr');
  await expect(fields.nth(-1)).toHaveCSS('direction', 'ltr');
});

test('A11Y-01 fields and segments are large enough for a mouse and for a finger', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const boxes = (controls: Locator) =>
    controls.evaluateAll((all) =>
      all.map((control) => {
        const { width, height } = control.getBoundingClientRect();
        return { width, height, text: Number.parseFloat(getComputedStyle(control).fontSize) };
      }),
    );
  const fields = await boxes(component(page, 'TextField').getByRole('textbox'));
  const choices = await boxes(component(page, 'SegmentedControl').locator('label'));
  expect(fields.length).toBeGreaterThan(0);
  expect(choices.length).toBeGreaterThan(0);
  for (const { height, text } of fields) {
    expect(height).toBeGreaterThanOrEqual(hasTouch ? 44 : 36);
    // An iPhone zooms into a field with smaller text, and stays there.
    if (hasTouch) expect(text).toBeGreaterThanOrEqual(16);
  }
  for (const { width, height } of choices) {
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(hasTouch ? 44 : 32);
  }
});

test('M00-06b theme and text size can be chosen in the gallery, and end with it', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const html = page.locator('html');
  const choose = async (group: string, name: string) => {
    const segment = page
      .getByRole('radiogroup', { name: group })
      .locator('label')
      .filter({ hasText: new RegExp(`^${name}$`) });
    await (hasTouch ? segment.tap() : segment.click());
    await expect(segment.getByRole('radio')).toBeChecked();
  };
  for (const [name, theme] of [
    ['Reading room', 'reading-room'],
    ['High contrast', 'high-contrast'],
    ['Dark', 'dark'],
    ['Light', 'light'],
  ] as const) {
    await choose('Theme', name);
    await expect(html).toHaveAttribute('data-theme', theme);
  }
  await choose('Theme', 'Automatic');
  await expect(html).not.toHaveAttribute('data-theme');
  await choose('Text size', '200 %');
  await expect(html).toHaveCSS('font-size', '32px');
  await choose('Theme', 'Reading room');

  await component(page, 'ButtonLink').getByRole('link').first().press('Enter');
  await expect(page).toHaveURL('/');
  await expect(html).toHaveCSS('font-size', '16px');
  await expect(html).not.toHaveAttribute('data-theme');
});
