// The components of packages/ui in the gallery, in real browsers (docs/ux/components.md, M00-06).
import type { Locator, Page } from '@playwright/test';
import { component, look, openGallery, specimen } from './support/gallery.ts';
import { chooseLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

/** Every row of the gallery that shows hover, focus and press: component, group, resting state. */
const ROWS = [
  ...['Primary', 'Secondary', 'Quiet', 'Danger', 'Irreversible'].map(
    (kind) => ['Button', kind, 'default', ''] as const,
  ),
  ['ButtonLink', 'Primary', 'default', ''],
  ['IconButton', 'Action', 'default', ''],
  ['IconButton', 'On and off', 'on', 'on, '],
  ['Toast', 'Action', 'default', ''],
] as const;

async function pressAt(page: Page, control: Locator): Promise<void> {
  await control.hover();
  await page.mouse.down();
}

for (const forcedColors of ['none', 'active'] as const) {
  const colors = forcedColors === 'none' ? 'the theme' : 'forced colours';

  test(`M00-06 the gallery shows hover and press as the pointer brings them about, in ${colors}`, async ({
    page,
    hasTouch,
  }) => {
    // A finger does not hover, and its press ends before anyone can look.
    if (hasTouch) return;
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    // The pressed link would be dragged along, and in WebKit the next press of Playwright's mouse
    // after a drag comes without its pointer event.
    await page.evaluate(() => {
      addEventListener('dragstart', (event) => {
        event.preventDefault();
      });
    });
    for (const [name, group, rest, prefix] of ROWS) {
      const part = component(page, name);
      const control = specimen(part, group, rest);
      const label = `${name}, ${group}`;
      const resting = await look(control);

      const hovered = await look(specimen(part, group, `${prefix}hover`));
      await control.hover();
      await expect.poll(() => look(control), `${label}: hover`).toEqual(hovered);

      const pressed = await look(specimen(part, group, `${prefix}pressed`));
      expect(pressed, `${label}: a press shows`).not.toEqual(resting);
      expect(pressed.moved, `${label}: 1 px down`).toBe('0px 1px');
      await pressAt(page, control);
      await expect.poll(() => look(control), `${label}: press`).toEqual(pressed);
      // Released elsewhere, so that the link does not open its address.
      await page.mouse.move(1, 1);
      await page.mouse.up();
      await expect.poll(() => look(control), `${label}: at rest again`).toEqual(resting);
    }
  });

  test(`A11Y-02 the gallery shows the focus as the keyboard brings it about, in ${colors}`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    // From here on the browser counts every focus as one of the keyboard.
    await page.keyboard.press('Tab');
    for (const [name, group, rest, prefix] of ROWS) {
      const part = component(page, name);
      const control = specimen(part, group, rest);
      const focused = await look(specimen(part, group, `${prefix}focus`));
      expect(focused.outline, `${name}, ${group}`).toMatch(/^2px solid .+ -?2px$/);
      await control.focus();
      await expect.poll(() => look(control), `${name}, ${group}`).toEqual(focused);
    }
  });
}

test('M00-06, A11Y-01 a press takes 90 ms, and nothing moves where motion is reduced', async ({
  page,
}) => {
  await openGallery(page);
  const time = (control: Locator) =>
    control.evaluate((element) => {
      const { transitionProperty, transitionDuration } = getComputedStyle(element);
      return { moves: transitionProperty.includes('translate'), transitionDuration };
    });
  const controls = [
    page.getByRole('banner').getByRole('button'),
    ...ROWS.map(([name, group, rest]) => specimen(component(page, name), group, rest)),
  ];
  for (const control of controls) {
    expect(await time(control)).toEqual({ moves: true, transitionDuration: '0.09s' });
  }
  const ring = specimen(component(page, 'Button'), 'Primary', 'loading')
    .getByRole('progressbar')
    .locator('svg');
  const turning = () => ring.evaluate((element) => element.getAnimations().length);
  expect(await turning()).toBe(1);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const control of controls) expect((await time(control)).moves).toBe(false);
  await expect.poll(turning, 'the ring of a waiting button').toBe(0);
});

test('A11Y-02 every control of the gallery is reached by the keyboard, in the order of the page', async ({
  page,
}) => {
  await openGallery(page);
  const reachable = page
    .getByRole('main')
    .locator('button:enabled, a, input:enabled')
    .and(page.locator(':not([tabindex="-1"])'));
  const count = await reachable.count();
  // Theme and text size; five kinds of button with four each (at rest, with an icon, loading,
  // compact), the one in use, two short and three long labels; the link; the action and the two that
  // switch; six fields and the button below one; three segmented controls with one stop each; four
  // selects; two buttons with a menu; three with a dialog; the action of a toast and two buttons that
  // show one; the way on from the empty state.
  expect(count).toBe(2 + (5 * 4 + 6) + 1 + 3 + (6 + 1) + 3 + 4 + 2 + 3 + (1 + 2) + 1);
  await page.getByRole('banner').getByRole('button').focus();
  for (let index = 0; index < count; index += 1) {
    await page.keyboard.press('Tab');
    await expect(reachable.nth(index)).toBeFocused();
  }
});

test('A11Y-02 a button that switches says so, and keeps its name', async ({ page, hasTouch }) => {
  await openGallery(page);
  const bold = component(page, 'IconButton').getByRole('button', { name: 'Bold' });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await (hasTouch ? bold.tap() : bold.click());
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await bold.press('Enter');
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
});

test('M00-06 a button that waits for the network keeps its size, with a ring of 12 px', async ({
  page,
}) => {
  await openGallery(page);
  const button = component(page, 'Button');
  for (const kind of ['Primary', 'Secondary', 'Quiet', 'Danger', 'Irreversible']) {
    const resting = await specimen(button, kind, 'with an icon').boundingBox();
    const waiting = specimen(button, kind, 'loading');
    const box = await waiting.boundingBox();
    expect(box?.width, kind).toBeCloseTo(resting?.width ?? 0, 1);
    expect(box?.height, kind).toBeCloseTo(resting?.height ?? 0, 1);
    const ring = await waiting.getByRole('progressbar').locator('svg').boundingBox();
    // The ring is 12 px wide; turned by an angle, its box is at most the diagonal.
    expect(ring?.width, kind).toBeGreaterThanOrEqual(11.99);
    expect(ring?.width, kind).toBeLessThanOrEqual(17);
  }
});

test('A11Y-02 a button says what it waits for, keeps the focus and takes no second press', async ({
  page,
}) => {
  await openGallery(page);
  const button = specimen(component(page, 'Button'), 'In use', 'waits two seconds after a press');
  await expect(button).toHaveAccessibleName('Look up');
  await button.press('Enter');
  await expect(button).toHaveAccessibleName('Looking up the DOI Look up');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  // React Aria reads the name out in a region of its own, which points to the button.
  const announced = page.getByRole('log').getByRole('img', { name: 'Looking up the DOI Look up' });
  await expect(announced).toHaveCount(1);
  await button.press('Enter');
  await expect(button).toHaveAccessibleName('Look up');
  await expect(button).toBeFocused();
});

test('A11Y-02 Chromium names a waiting button by what it waits for and its label', async ({
  page,
  browserName,
}) => {
  // Only Chromium shows its accessibility tree; the test above uses Playwright's own calculation.
  if (browserName !== 'chromium') return;
  await openGallery(page);
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const waiting = nodes
    .filter((node) => node.role?.value === 'button')
    .map((node) => String(node.name?.value))
    .filter((name) => name.startsWith('Waiting for the network'));
  expect(waiting).toContain('Waiting for the network Export');
  expect(waiting).toHaveLength(5);
});

test('A11Y-01 every control is large enough for a mouse and for a finger', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const sizes = async (name: string) =>
    component(page, name)
      .locator('button, a')
      .evaluateAll((controls) =>
        controls.map((control) => {
          const { width, height } = control.getBoundingClientRect();
          return Math.min(width, height);
        }),
      );
  // docs/ux/design-system.md, "Sizes": a hit area of 28 px for the mouse, 44 px for a finger.
  for (const [name, least] of [
    ['Button', 32],
    ['ButtonLink', 36],
    ['IconButton', 28],
  ] as const) {
    const all = await sizes(name);
    expect(all.length).toBeGreaterThan(0);
    expect(Math.min(...all), name).toBeGreaterThanOrEqual(hasTouch ? 44 : least);
  }
});

for (const width of [320, 1280]) {
  test(`M00-06 the gallery fits a window of ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await openGallery(page);
    for (const language of ['English', 'Test: longer text', 'Test: right to left']) {
      if (language !== 'English') await chooseLanguage(page, language);
      for (const fontSize of ['100%', '200%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        const { scroll, client, cut } = await page.evaluate(() => {
          const root = document.documentElement;
          const edge = root.clientWidth;
          return {
            scroll: root.scrollWidth,
            client: edge,
            // A control outside the window, or a label that is wider than its control.
            cut: [
              ...document.querySelectorAll(
                'main button, main a, main label, main input[type=text], main [role=option], main [role=menuitem]',
              ),
            ]
              // Each select of React Aria has one of the browser out of sight, for its autofill.
              .filter((control) => control.closest('[aria-hidden=true]') === null)
              .filter((control) => {
                const box = control.getBoundingClientRect();
                return (
                  box.left < 0 ||
                  box.right > edge ||
                  // What someone typed scrolls inside its field.
                  (control.localName !== 'input' && control.scrollWidth > control.clientWidth)
                );
              })
              .map((control) => control.textContent),
          };
        });
        const label = `${language}, text at ${fontSize}`;
        expect(scroll, label).toBe(client);
        expect(cut, label).toEqual([]);
      }
    }
  });
}

/** Tooltips are for the eye: a screen reader has the same words as the name of the button. */
const tooltip = (page: Page) => page.getByRole('tooltip', { includeHidden: true });

const FRAME = 20;

/**
 * Moves the stopped clock on frame by frame: an open tooltip waits for two before it shows, and React
 * asks for each of them only when it has drawn.
 */
async function passTime(page: Page, ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += FRAME) await page.clock.runFor(FRAME);
}

/** The tooltip shows this text before the stopped clock has moved on by `ms`. */
async function expectTooltipWithin(page: Page, text: string, ms: number): Promise<void> {
  let left = ms;
  await expect(async () => {
    if (left > 0) await page.clock.runFor(FRAME);
    left -= FRAME;
    await expect(tooltip(page)).toHaveText(text, { timeout: 250 });
  }).toPass({ timeout: 10_000 });
}

test('M00-06 a tooltip opens after 400 ms under the mouse, and at once at the next button', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const icons = component(page, 'IconButton');
  const bold = icons.getByRole('button', { name: 'Bold' });
  if (hasTouch) {
    // A finger never opens one: it would only cover what the press changes.
    await bold.tap();
    await expect(bold).toHaveAttribute('aria-pressed', 'true');
    await expect(tooltip(page)).toHaveCount(0);
    return;
  }
  await bold.scrollIntoViewIfNeeded();
  // React Aria takes only a mouse that has moved for one.
  await page.mouse.move(1, 1);
  // Only installed, the clock would run on while the test works: on a slow machine past the 400 ms.
  await page.clock.install({ time: new Date('2026-01-01T08:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T09:00:00Z'));
  await bold.hover();
  await passTime(page, 380);
  await expect(tooltip(page)).toHaveCount(0);
  await expectTooltipWithin(page, 'Bold', 100);
  await icons.getByRole('button', { name: 'Inspector' }).first().hover();
  await expectTooltipWithin(page, 'Inspector', 100);
});

test('A11Y-02 a tooltip opens with the keyboard focus, also where the page scrolls to it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await openGallery(page);
  await page.keyboard.press('Tab');
  const close = specimen(component(page, 'IconButton'), 'Action', 'default');
  // The control before it, so that the key itself moves the focus.
  await component(page, 'ButtonLink').getByRole('link').first().focus();
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  await expect(close).not.toBeInViewport();
  // React Aria closes a tooltip when the page scrolls, and this focus scrolls it. The page has to
  // listen before the key is pressed: sent at the same time, the key can be the faster one.
  const scroll = await page.evaluateHandle(() => ({
    isOver: new Promise((resolve) => {
      const twoFramesLater = () => requestAnimationFrame(() => requestAnimationFrame(resolve));
      addEventListener('scroll', twoFramesLater, { capture: true, once: true });
    }),
  }));
  await page.keyboard.press('Tab');
  await scroll.evaluate(({ isOver }) => isOver);
  await expect(close).toBeInViewport();
  await expect(tooltip(page)).toHaveText('Close');
  await expect(tooltip(page)).toBeInViewport({ ratio: 1 });
  // It repeats the name, so it is no description: a screen reader would say it twice.
  await expect(close).toHaveAccessibleName('Close');
  await expect(close).toHaveAccessibleDescription('');

  // Ctrl begins the zoom that makes the tooltip readable (WCAG 1.4.13).
  await page.keyboard.press('Control');
  await expect(tooltip(page)).toHaveText('Close');
  await page.keyboard.press('Escape');
  await expect(tooltip(page)).toHaveCount(0);
  await expect(close).toBeFocused();
});

test('A11Y-02 a tooltip has its button in view before it opens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await openGallery(page);
  await page.keyboard.press('Tab');
  const close = specimen(component(page, 'IconButton'), 'Action', 'default');
  await expect(close).not.toBeInViewport();
  // WebKit scrolls to a focus in its own time. Here the browser does not scroll at all, so that the
  // test does not depend on when.
  await close.evaluate((button) => {
    button.focus({ preventScroll: true });
  });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(tooltip(page)).toHaveText('Close');
  await expect(tooltip(page)).toBeInViewport({ ratio: 1 });
});

test('M00-06 a tooltip closes with a press and when the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await openGallery(page);
  await page.keyboard.press('Tab');
  const icons = component(page, 'IconButton');
  const close = specimen(icons, 'Action', 'default');
  await close.focus();
  await expect(tooltip(page)).toHaveText('Close');
  await close.press('Enter');
  await expect(tooltip(page)).toHaveCount(0);

  await icons.getByRole('button', { name: 'Bold' }).focus();
  await expect(tooltip(page)).toHaveText('Bold');
  await page.evaluate(() => {
    scrollBy(0, -20);
  });
  await expect(tooltip(page)).toHaveCount(0);
});
