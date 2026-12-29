// The dialogs of packages/ui in the gallery, in real browsers: on phones sheets from below
// (docs/ux/components.md, "Dialog and sheet", M00-06c).
import type { Locator, Page } from '@playwright/test';
import { component, look, openGallery, specimen } from './support/gallery.ts';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expectOpen, expectShown, openDialog as dialog } from './support/shown.ts';
import { expect, test } from './support/test.ts';

/** In the order of the gallery: a question that nothing can undo, a form, a long text. */
const DIALOGS = [
  ['Delete the project', 'alertdialog', 'Delete “Perpetual Peace” for good?', 480],
  ['Export', 'dialog', 'Export', 640],
  ['Show the review', 'dialog', 'What the review changes', 880],
] as const;

const opener = (page: Page, name: string) =>
  component(page, 'Dialog').getByRole('button', { name, exact: true });

const use = (control: Locator, hasTouch: boolean) => (hasTouch ? control.tap() : control.click());

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('Not on the screen.');
  return found;
};

test('A11Y-02 a dialog needs only the keyboard, keeps the focus and gives it back', async ({
  page,
}) => {
  await openGallery(page);
  await page.keyboard.press('Tab');
  for (const [name, role, title] of DIALOGS) {
    await opener(page, name).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole(role, { name: title, exact: true })).toBeFocused();
    // The focus stays in the dialog: the page behind it is inert.
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      await expect(dialog(page).locator(':focus'), `${name}: ${key}`).toHaveCount(1);
    }
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(opener(page, name)).toBeFocused();
  }

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(opener(page, 'Delete the project')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveAccessibleDescription(/^The project and its 14 sources/);
  await page.keyboard.press('Tab');
  await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(component(page, 'Dialog').getByRole('status')).toHaveText('Deleted for good');
  await expect(opener(page, 'Delete the project')).toBeFocused();
});

test('A11Y-02 the keyboard scrolls a long text, whose title and actions stay in view', async ({
  page,
  viewport,
}) => {
  await page.setViewportSize({ width: viewport?.width ?? 1280, height: 640 });
  await openGallery(page);
  await opener(page, 'Show the review').press('Enter');
  await expectOpen(dialog(page));
  const text = dialog(page).getByRole('group', { name: 'What the review changes' });
  await page.keyboard.press('Tab');
  await expect(text).toBeFocused();
  await page.keyboard.press('End');
  await expect(text.getByRole('listitem').last()).toBeInViewport({ ratio: 1 });
  await expect(dialog(page).getByRole('heading')).toBeInViewport({ ratio: 1 });
  await expect(dialog(page).getByRole('button')).toBeInViewport({ ratio: 1 });

  // In a window in which nothing scrolls, and in one in which everything does.
  for (const height of [3000, 200]) {
    await page.setViewportSize({ width: viewport?.width ?? 1280, height });
    await expect(text, 'no stop any more').toHaveCount(0);
    await expect(dialog(page).locator(':focus'), 'still there').toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('M00-06c a press beside a dialog closes it, unless something would be lost', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const beside = () => (hasTouch ? page.touchscreen.tap(5, 5) : page.mouse.click(5, 5));
  for (const [name] of DIALOGS) {
    await use(opener(page, name), hasTouch);
    await expectOpen(dialog(page));
    await beside();
    await expect(dialog(page), name).toHaveCount(0);
  }

  // Then both lead to the way out, and the next key goes it.
  const field = dialog(page).getByRole('textbox', { name: 'File name' });
  const cancel = dialog(page).getByRole('button', { name: 'Cancel' });
  for (const refused of [beside, () => page.keyboard.press('Escape')]) {
    await use(opener(page, 'Export'), hasTouch);
    await expectOpen(dialog(page));
    await use(field, hasTouch);
    await field.fill('Peace');
    await refused();
    await expect(cancel).toBeFocused();
    expect((await look(cancel)).outline, 'shows where the focus went').toContain('2px solid');
    await expect(field).toHaveValue('Peace');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
  }
});

test('M00-06c Enter in a field does what the dialog is there for, which begins afresh', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  await opener(page, 'Export').press('Enter');
  const format = dialog(page).getByRole('button', { name: 'Format' });
  await use(format, hasTouch);
  await use(page.getByRole('option', { name: 'LaTeX' }), hasTouch);
  const field = dialog(page).getByRole('textbox', { name: 'File name' });
  await field.fill('Peace');
  await field.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(component(page, 'Dialog').getByRole('status')).toHaveText('Exported');
  await opener(page, 'Export').press('Enter');
  await expect(field).toHaveValue('');
  await expect(format).toHaveAccessibleName('Format Word');
});

test('M00-06c a list of a dialog opens above it, and Escape closes only the list', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  await opener(page, 'Export').press('Enter');
  const format = dialog(page).getByRole('button', { name: 'Format' });
  await format.press('Enter');
  const list = page.getByRole('dialog', { name: 'Format' });
  await expectShown(list);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(format).toBeFocused();
  await use(format, hasTouch);
  await use(list.getByRole('option', { name: 'LaTeX' }), hasTouch);
  await expect(format).toHaveAccessibleName('Format LaTeX');
  await expect(dialog(page)).toHaveCount(1);
});

test('A11Y-02 going forward with a dialog open closes it, whatever it holds', async ({ page }) => {
  await openGallery(page);
  // The page that comes next has to be of this document; its heading takes the focus.
  await specimen(component(page, 'ButtonLink'), 'Primary', 'default').press('Enter');
  await expect(page).toHaveURL('/');
  await page.goBack();
  await opener(page, 'Export').press('Enter');
  await dialog(page).getByRole('textbox', { name: 'File name' }).fill('Peace');
  await page.goForward();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeFocused();
});

/** Moves a finger down over an element, in steps of 50 ms, and lifts it; in no time without any. */
const swipe = (target: Locator, down: number, steps: number) =>
  target.evaluate(
    async (element, way) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const send = (type: string, moved: number) =>
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: left + width / 2,
            clientY: top + height / 2 + moved,
          }),
        );
      send('pointerdown', 0);
      for (let step = 1; step <= way.steps; step += 1) {
        await new Promise((resume) => setTimeout(resume, 50));
        send('pointermove', (way.down * step) / way.steps);
      }
      if (way.steps === 0) send('pointermove', way.down);
      send('pointerup', way.down);
    },
    { down, steps },
  );

test('M00-06c a swipe down closes the sheet of a phone, a short slow one does not', async ({
  page,
  viewport,
}) => {
  if (viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  const title = dialog(page).getByRole('heading');
  await opener(page, 'Show the review').press('Enter');
  await expectOpen(dialog(page));
  const sheet = await box(dialog(page).locator('..'));

  // A second for less than a third of its height.
  await swipe(title, sheet.height * 0.28, 20);
  await expectOpen(dialog(page));
  expect(await box(dialog(page).locator('..')), 'back in its place').toEqual(sheet);
  await swipe(dialog(page).getByRole('group').first(), sheet.height, 5);
  await expectOpen(dialog(page));
  expect(await box(dialog(page).locator('..')), 'a text that scrolls uses the finger').toEqual(
    sheet,
  );

  await swipe(title, sheet.height * 0.38, 20);
  await expect(dialog(page), 'a long way').toHaveCount(0);
  await expect(opener(page, 'Show the review')).toBeFocused();
  await opener(page, 'Show the review').press('Enter');
  await expectOpen(dialog(page));
  // In steps, a computer under load would be as slow as a slow finger.
  await swipe(title, 60, 0);
  await expect(dialog(page), 'a flick').toHaveCount(0);
});

test('M00-06c no swipe closes a sheet with something to lose, which has no handle', async ({
  page,
  viewport,
}) => {
  if (viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  await opener(page, 'Export').press('Enter');
  await expectOpen(dialog(page));
  const handle = dialog(page).locator('..').locator('> div > div');
  await expect(handle).toHaveCount(1);
  const before = await box(dialog(page));
  const field = dialog(page).getByRole('textbox');
  await field.fill('Peace');
  await expect(handle).toHaveCount(0);
  await swipe(dialog(page).getByRole('heading'), 300, 0);
  await expectOpen(dialog(page));
  expect(await box(dialog(page)), 'without the handle, too').toEqual(before);

  // A phone that is turned makes a dialog of it.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await box(dialog(page).locator('..'))).width).toBe(640);
  await expect(field).toHaveValue('Peace');
});

test('M00-06c a finger does not move a dialog in the middle of the window', async ({
  page,
  viewport,
}) => {
  if (viewport === null || viewport.width < 600) return;
  await openGallery(page);
  await opener(page, 'Delete the project').press('Enter');
  await expectOpen(dialog(page));
  const before = await box(dialog(page));
  await swipe(dialog(page).getByRole('heading'), 300, 0);
  await expectOpen(dialog(page));
  expect(await box(dialog(page))).toEqual(before);
});

/** Moves a real finger from a place, which only Chromium can be told to do. */
const realFinger = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const pull = async (from: { x: number; y: number }, down: number) => {
    const touchPoints = (way: number) => [{ x: from.x, y: from.y + way }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(0) });
    for (let step = 1; step <= 10; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: touchPoints((down * step) / 10),
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  return { cdp, pull };
};

test('M00-06c a real finger pulls the sheet down and scrolls the text in it, in Chromium', async ({
  page,
  browserName,
  viewport,
}) => {
  if (browserName !== 'chromium' || viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  await opener(page, 'Show the review').press('Enter');
  await expectOpen(dialog(page));
  const { pull } = await realFinger(page);
  const text = dialog(page).getByRole('group').first();
  const scrolled = () => text.evaluate((element) => element.scrollTop);
  const { x, y } = await box(text);
  await pull({ x: x + 100, y: y + 400 }, -300);
  await expect.poll(scrolled).toBeGreaterThan(200);
  await pull({ x: x + 100, y: y + 100 }, 300);
  await expect.poll(scrolled).toBeLessThan(50);
  await expectOpen(dialog(page));
  const close = await box(dialog(page).getByRole('button'));
  await pull({ x: close.x + 10, y: close.y + 10 }, 60);
  await expectOpen(dialog(page));
  const title = await box(dialog(page).getByRole('heading'));
  await pull({ x: title.x + 100, y: title.y + 10 }, 450);
  await expect(dialog(page)).toHaveCount(0);
});

test('A11Y-01 a real finger reaches the actions in a window with little room, in Chromium', async ({
  page,
  browserName,
  viewport,
}) => {
  if (browserName !== 'chromium' || viewport === null || viewport.width >= 600) return;
  // What a keyboard on the screen leaves of a small phone with large text.
  await page.setViewportSize({ width: 320, height: 300 });
  await openGallery(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await opener(page, 'Delete the project').press('Enter');
  await expectOpen(dialog(page));
  const action = dialog(page).getByRole('button', { name: 'Delete for good' });
  await expect(action).not.toBeInViewport();
  const { pull } = await realFinger(page);
  await expect(async () => {
    await pull({ x: 160, y: 250 }, -200);
    await expect(action).toBeInViewport({ ratio: 1, timeout: 500 });
  }).toPass();
  // Back again, which is no swipe that closes it, wherever it begins.
  await expect(async () => {
    await pull({ x: 160, y: 80 }, 200);
    await expect(dialog(page).getByRole('heading')).toBeInViewport({ ratio: 1, timeout: 500 });
  }).toPass();
  await expectOpen(dialog(page));
});

test('A11Y-01 where two fingers have enlarged the page, one moves the part that shows, in Chromium', async ({
  page,
  browserName,
  viewport,
}) => {
  if (browserName !== 'chromium' || viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  const { cdp, pull } = await realFinger(page);
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  /** How far the part of the window that shows is from its upper edge. */
  const offset = () => page.evaluate(() => window.visualViewport?.offsetTop ?? 0);
  await opener(page, 'Delete the project').focus();
  await expect(async () => {
    await pull({ x: 100, y: 100 }, 400);
    expect(await offset()).toBe(0);
  }).toPass();
  await page.keyboard.press('Enter');
  await expectOpen(dialog(page));
  const surface = dialog(page).locator('..');
  const top = () => surface.evaluate((element) => element.getBoundingClientRect().top);
  const place = await top();
  expect(await offset(), 'the sheet is brought into view').toBeGreaterThan(200);

  await pull({ x: 100, y: (await box(dialog(page).getByRole('heading'))).y * 2 }, 200);
  await expect.poll(offset).toBeLessThan(150);
  await expectOpen(dialog(page));
  expect(await top(), 'no swipe').toBe(place);
});

test('M00-06c a dialog keeps clear of what a phone on its side cuts out, in Chromium', async ({
  page,
  browserName,
  viewport,
}) => {
  if (browserName !== 'chromium' || viewport === null || viewport.width >= 600) return;
  await page.setViewportSize({ width: 852, height: 393 });
  const { cdp } = await realFinger(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59 } });
  await openGallery(page);
  await opener(page, 'Show the review').press('Enter');
  await expectOpen(dialog(page));
  expect(await box(dialog(page).locator('..'))).toMatchObject({ x: 59, width: 852 - 2 * 59 });
});

test('M00-06c a dialog has its width in the middle, and is a sheet below 600 px', async ({
  page,
  viewport,
}) => {
  await openGallery(page);
  // The screen of a phone is three times as dense: a window as wide as on a desktop then has so many
  // points that WebKit takes seconds to draw it.
  const widestWindow = Math.max(600, viewport?.width ?? 0);
  for (const [width, height] of (
    [
      [1280, 800],
      [600, 800],
      [599, 800],
      [390, 844],
    ] as const
  ).filter(([width]) => width <= widestWindow)) {
    await page.setViewportSize({ width, height });
    for (const [name, , , widest] of DIALOGS) {
      const label = `${name} at ${String(width)} px`;
      await opener(page, name).press('Enter');
      await expectOpen(dialog(page));
      const surface = await box(dialog(page).locator('..'));
      const { y } = await box(dialog(page));
      if (width < 600) {
        expect(surface, label).toMatchObject({ x: 0, width });
        expect(surface.y + surface.height, label).toBeCloseTo(height, 0);
        expect(surface.height, label).toBeLessThanOrEqual(height * 0.92 + 1);
      } else {
        expect(surface.width, label).toBe(Math.min(widest, width - 32));
        expect(surface.x, label).toBeCloseTo((width - surface.width) / 2, 0);
        expect(surface.y, label).toBeCloseTo((height - surface.height) / 2, 0);
      }
      expect(y, label).toBeGreaterThanOrEqual(16);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
    }
  }
});

/** A test each: together they need longer than one test may take where the computer has little time. */
const LANGUAGES = [
  ['English', 'en', 'ltr'],
  ['Test: longer text', 'en-XA', 'ltr'],
  ['Test: right to left', 'ar-XB', 'rtl'],
] as const;

for (const [width, height] of [
  [320, 568],
  [320, 256],
  [667, 375],
] as const) {
  for (const [language, locale, direction] of LANGUAGES) {
    test(`A11Y-01 everything in a dialog can be reached in a window of ${String(width)} × ${String(height)} px, also with large text: ${language}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openGallery(page);
      if (language !== 'English') await chooseLanguage(page, language);
      await expectLanguage(page, locale, direction);
      // A window this low is one of 1280 × 1024 px at a zoom of 400 %: its text is large already.
      for (const fontSize of height < 300 ? ['100%'] : ['100%', '200%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        for (const index of DIALOGS.keys()) {
          const label = `${DIALOGS[index]?.[0] ?? ''}, ${fontSize}`;
          await component(page, 'Dialog').getByRole('button').nth(index).press('Enter');
          await expectOpen(dialog(page));
          const surface = await box(dialog(page).locator('..'));
          expect(surface.x, label).toBeGreaterThanOrEqual(0);
          expect(surface.x + surface.width, label).toBeLessThanOrEqual(width);
          expect(surface.y, label).toBeGreaterThanOrEqual(0);
          expect(surface.y + surface.height, label).toBeLessThanOrEqual(height + 1);
          const cut = await dialog(page).evaluate((element) =>
            [element, ...element.querySelectorAll(':not([aria-hidden=true], [aria-hidden=true] *)')]
              .filter((one) => one.scrollWidth > one.clientWidth && one.clientWidth > 0)
              .map((one) => one.outerHTML.slice(0, 80)),
          );
          expect(cut, label).toEqual([]);
          const controls = dialog(page).locator('h2, button, input');
          for (const control of await controls.all()) {
            await control.scrollIntoViewIfNeeded();
            await expect(control, label).toBeInViewport({ ratio: 0.9 });
          }
          await page.keyboard.press('Escape');
          await expect(dialog(page)).toHaveCount(0);
        }
      }
    });
  }
}

test('M00-06c, A11Y-01 a dialog takes 240 ms to open, no time where motion is reduced, and is gone at once', async ({
  page,
  viewport,
}) => {
  await openGallery(page);
  const isPhone = viewport !== null && viewport.width < 600;
  await page.evaluate(() => {
    const moves: string[] = [];
    Object.assign(window, { moves });
    addEventListener('transitionrun', ({ target, propertyName }) => {
      // Around the dialog, which does not move itself.
      if (!(target instanceof HTMLElement)) return;
      if (target.querySelector('[role=dialog], [role=alertdialog]') === null) return;
      moves.push(`${propertyName} ${getComputedStyle(target).transitionDuration}`);
    });
  });
  // On a touch screen React Aria begins twice and takes the first time back.
  const moves = async () =>
    new Set(await page.evaluate(() => (window as unknown as { moves: string[] }).moves.splice(0)));
  const button = opener(page, 'Delete the project');
  await button.press('Enter');
  await expectOpen(dialog(page));
  expect(await moves()).toEqual(
    new Set(['opacity 0.24s', ...(isPhone ? ['translate 0.24s'] : [])]),
  );
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // Closed again while it still moves: whoever goes on typing does so where the focus is back.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--duration-panel', '60s');
  });
  await button.press('Enter');
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await moves();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button.press('Enter');
  await expectOpen(dialog(page));
  expect(await moves()).toEqual(new Set());
});
