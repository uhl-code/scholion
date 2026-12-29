// The toasts of packages/ui in the gallery, in real browsers (docs/ux/components.md, "Toast",
// M00-06d). How F6 goes round the regions of the page is tested in
// apps/web/src/shell/app-frame.browser.test.tsx.
import type { Locator, Page } from '@playwright/test';
import { realFinger, swipe } from './support/finger.ts';
import { component, look, openGallery, toastIn, toasts } from './support/gallery.ts';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expectOpen, expectShown, openDialog as dialog } from './support/shown.ts';
import { expect, test } from './support/test.ts';

const inUse = (page: Page) => component(page, 'Toast').getByRole('group', { name: 'In use' });
const undo = (page: Page) => toasts(page).getByRole('button', { name: 'Undo' });
const use = (control: Locator, hasTouch: boolean) => (hasTouch ? control.tap() : control.click());
const opener = (page: Page, name: string) =>
  component(page, 'Dialog').getByRole('button', { name, exact: true });

/** Shows “Block deleted” with “Undo”, and waits until it has faded in. */
async function deleteBlock(page: Page): Promise<Locator> {
  await inUse(page).getByRole('button', { name: 'Delete the block' }).press('Enter');
  const toast = toastIn(page);
  await expectShown(toast);
  return toast;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** How much of two boxes lies one above the other, in square pixels. */
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The same behind something open, where nobody can press what is inert: work that goes on there. */
async function deleteBehind(page: Page): Promise<void> {
  await inUse(page)
    .getByRole('button', { name: 'Delete the block', includeHidden: true })
    .evaluate((button: HTMLElement) => {
      button.click();
    });
  await expectShown(toastIn(page));
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('Not on the screen.');
  return found;
};

test('A11Y-02 F6 leads to a toast and back, and its action gives the focus back', async ({
  page,
}) => {
  await openGallery(page);
  const button = inUse(page).getByRole('button', { name: 'Delete the block' });
  await deleteBlock(page);
  await expect(button, 'it takes no focus of its own').toBeFocused();
  await expect(page.getByRole('region', { name: 'Notifications' })).toHaveCount(1);
  await page.keyboard.press('F6');
  await expect(undo(page)).toBeFocused();
  await expect(undo(page)).toHaveAccessibleDescription('Block deleted');
  expect((await look(undo(page))).outline).toMatch(/^2px solid .+ -2px$/);
  await page.keyboard.press('F6');
  await expect(button).toBeFocused();
  await page.keyboard.press('Shift+F6');
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toasts(page)).toBeEmpty();
  await expect(button).toBeFocused();
  await expect(page.getByRole('region', { name: 'Notifications' })).toHaveCount(0);

  await deleteBlock(page);
  await page.keyboard.press('F6');
  await page.keyboard.press('Escape');
  await expect(toasts(page)).toBeEmpty();
  await expect(button).toBeFocused();
});

test('A11Y-01 a toast stays for 8 seconds, and as long as the focus or the pointer is on it', async ({
  page,
  viewport,
  hasTouch,
}) => {
  await page.clock.install();
  await openGallery(page);
  const { width, height } = viewport ?? { width: 1280, height: 720 };
  if (!hasTouch) {
    // A mouse that lies there already when it comes does not hold it.
    await page.mouse.move(width / 2, height - 30);
    await deleteBlock(page);
    await page.clock.fastForward(8000);
    await expect(toasts(page)).toBeEmpty();
    await page.mouse.move(1, 1);
  }
  const toast = await deleteBlock(page);
  await page.clock.fastForward(5000);
  await page.keyboard.press('F6');
  await expect(undo(page)).toBeFocused();
  await page.clock.fastForward(60_000);
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('F6');
  if (!hasTouch) {
    await toast.hover();
    await page.clock.fastForward(60_000);
    await expect(toast).toBeVisible();
    await page.mouse.move(1, 1);
  }
  // Its time begins anew, less what the steps before have taken.
  await page.clock.fastForward(6000);
  await expect(toast).toBeVisible();
  await page.clock.fastForward(2000);
  await expect(toasts(page)).toBeEmpty();
});

test('M00-06d what a dialog has done is said where a screen reader hears it, in no inert part of the page', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    for (const status of document.querySelectorAll('[role=status]')) {
      new MutationObserver(() => {
        const isInert = status.closest('[inert], [aria-hidden=true]') !== null;
        heard.push(`${isInert ? 'inert' : 'heard'}: ${status.textContent}`);
      }).observe(status, { childList: true });
    }
  });
  await opener(page, 'Delete the project').press('Enter');
  await expectOpen(dialog(page));
  await dialog(page).getByRole('button', { name: 'Delete for good' }).press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(toasts(page)).toHaveText('Project deleted for good');
  await expect(opener(page, 'Delete the project')).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([
    'heard: Project deleted for good',
  ]);
  // Without an action F6 leads to the message itself. A press leaves the focus where it is.
  const message = toasts(page).getByRole('group', { name: 'Project deleted for good' });
  await expectShown(toastIn(page));
  if (hasTouch) await message.tap();
  else await message.click({ button: 'right' });
  await expect(opener(page, 'Delete the project')).toBeFocused();
  await page.keyboard.press('F6');
  await expect(message).toBeFocused();
});

test('A11Y-02 a toast that comes while a dialog is open can be used, and leaves it open', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  await deleteBlock(page);
  await opener(page, 'Export').press('Enter');
  await expectOpen(dialog(page));
  await expect(toasts(page), 'it would cover the buttons of the sheet').toBeEmpty();
  await deleteBehind(page);
  const actions = dialog(page).getByRole('button', { name: /Cancel|Export/ });
  await expect(actions).toHaveCount(2);
  for (const action of await actions.all()) {
    expect(overlap(await box(toastIn(page)), await box(action)), 'the actions stay free').toBe(0);
  }
  // Nothing in the dialog had the focus yet but the dialog itself, which now shows it.
  await page.keyboard.press('F6');
  await expect(dialog(page)).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('F6');
  await expect(dialog(page)).toBeFocused();
  await expect(dialog(page)).toHaveCSS('outline-style', 'solid');
  const field = dialog(page).getByRole('textbox', { name: 'File name' });
  await field.focus();

  await page.keyboard.press('F6');
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('F6');
  await expect(field).toBeFocused();
  await page.keyboard.press('F6');
  await page.keyboard.press('Escape');
  await expect(toasts(page)).toBeEmpty();
  await expect(field, 'Escape closed the toast alone').toBeFocused();

  // A press takes nothing from the field, so that the keyboard of a phone stays on the screen.
  await deleteBehind(page);
  await use(undo(page), hasTouch);
  await expect(toasts(page)).toBeEmpty();
  await expect(field).toBeFocused();
  await expectOpen(dialog(page));
});

test('A11Y-02 F6 leads from an open list to a toast and back, and the list stays open', async ({
  page,
}) => {
  await openGallery(page);
  await deleteBlock(page);
  const menu = component(page, 'Menu').getByRole('button', { name: 'More actions' }).first();
  await menu.press('Enter');
  const entry = page.getByRole('dialog').getByRole('menuitem').first();
  await expect(entry).toBeFocused();
  await expect(toasts(page), 'it would lie on the end of the list').toBeEmpty();
  await deleteBehind(page);
  await page.keyboard.press('F6');
  await expect(undo(page)).toBeFocused();
  await page.keyboard.press('F6');
  await expect(entry).toBeFocused();
});

test('M00-06d a swipe down or a click on the message sends a toast away, and the focus stays', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  const trigger = inUse(page).getByRole('button', { name: 'Delete the block' });
  const toast = await deleteBlock(page);
  const message = toast.getByText('Block deleted');
  if (hasTouch) {
    await swipe(message, 10, 5);
    await expectShown(toast);
    await message.tap();
    await expect(toast, 'a tap may have been meant for the action').toBeVisible();
    await swipe(message, 80, 0);
  } else {
    await message.click();
  }
  await expect(toasts(page)).toBeEmpty();
  await expect(trigger).toBeFocused();
});

test('M00-06d a real finger pushes a toast away, in Chromium', async ({
  page,
  browserName,
  hasTouch,
}) => {
  if (browserName !== 'chromium' || !hasTouch) return;
  await openGallery(page);
  const place = await box((await deleteBlock(page)).getByText('Block deleted'));
  const { pull } = await realFinger(page);
  const scrolled = await page.evaluate(() => window.scrollY);
  await pull({ x: place.x + 20, y: place.y + 10 }, 60);
  await expect(toasts(page)).toBeEmpty();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
});

test('M00-06d a toast stands in the middle, 16 px above the lower edge of what shows', async ({
  page,
  viewport,
  hasTouch,
}) => {
  await openGallery(page);
  const { width, height } = viewport ?? { width: 1280, height: 720 };
  const toast = await deleteBlock(page);
  await page.keyboard.press('F6');
  const place = await box(toast);
  expect(place.x + place.width / 2).toBeCloseTo(width / 2, 0);
  expect(place.y + place.height).toBeCloseTo(height - 16, 0);
  expect(place.height).toBeCloseTo(hasTouch ? 48 : 40, 0);
  // Its border is wider there.
  await page.evaluate(() => (document.documentElement.dataset['theme'] = 'high-contrast'));
  expect((await box(toast)).height).toBeCloseTo(hasTouch ? 48 : 40, 0);

  // No browser here has a keyboard on the screen, which takes its room from this alone.
  await page.evaluate(() => {
    const view = window.visualViewport;
    if (view === null) throw new Error('No visual viewport.');
    const { height: whole } = view;
    Object.defineProperty(view, 'height', { configurable: true, get: () => whole - 300 });
    view.dispatchEvent(new Event('resize'));
  });
  expect((await box(toast)).y).toBeCloseTo(place.y - 300, 0);
  await page.keyboard.press('Escape');
  const next = await deleteBlock(page);
  expect((await box(next)).y, 'from the beginning').toBeCloseTo(place.y - 300, 0);
});

test('A11Y-02 nothing that gets the focus is hidden behind a toast', async ({
  page,
  browserName,
}) => {
  await page.clock.install();
  await openGallery(page);
  await inUse(page).getByRole('button', { name: 'Save a copy' }).press('Enter');
  await expect(toasts(page)).not.toBeEmpty();
  // Up from the end of the page and down from its beginning: each scrolls to one edge.
  await page.getByRole('banner').getByRole('button').focus();
  const hidden = await page.evaluate(async () => {
    const found: string[] = [];
    const toast = document.querySelector('[data-react-aria-top-layer] [data-region] > div');
    const main = document.querySelector('main');
    if (toast === null || main === null) return ['no toast'];
    const stops = [...main.querySelectorAll<HTMLElement>('a, button, input')].filter(
      (stop) => stop.tabIndex >= 0 && !stop.matches(':disabled, [hidden], [aria-hidden=true] *'),
    );
    for (const stop of [...stops, ...stops.toReversed()]) {
      stop.focus();
      // WebKit scrolls a moment later.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const [over, under] = [toast.getBoundingClientRect(), stop.getBoundingClientRect()];
      const isUnder =
        under.top >= over.top &&
        under.bottom <= over.bottom &&
        under.left >= over.left &&
        under.right <= over.right;
      if (isUnder) found.push(stop.textContent || stop.outerHTML.slice(0, 80));
    }
    return [stops.length > 50, ...found];
  });
  expect(hidden, browserName).toEqual([true]);
});

test('A11Y-01 a toast stands in the part of an enlarged page that shows, in Chromium', async ({
  page,
  browserName,
  viewport,
}) => {
  if (browserName !== 'chromium' || viewport === null || viewport.width >= 600) return;
  await openGallery(page);
  const cdp = await page.context().newCDPSession(page);
  const toast = await deleteBlock(page);
  await page.keyboard.press('F6');
  for (const pageScaleFactor of [2, 4]) {
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor });
    await expect
      .poll(() =>
        toast.evaluate((element) => {
          const view = window.visualViewport;
          if (view === null) return 'no visual viewport';
          const [top, right, bottom, left] = [
            view.offsetTop,
            view.offsetLeft + view.width,
            view.offsetTop + view.height,
            view.offsetLeft,
          ];
          for (const part of [element, ...element.querySelectorAll('span, button')]) {
            const place = part.getBoundingClientRect();
            const isInside = place.left >= left && place.right <= right && place.top >= top;
            if (!isInside) return `cut off: ${part.outerHTML.slice(0, 60)}`;
          }
          return Math.round(bottom - element.getBoundingClientRect().bottom);
        }),
      )
      .toBe(16);
  }
});

test('A11Y-01 nothing of a toast is cut off at 320 px, in every language and with large text', async ({
  page,
  hasTouch,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openGallery(page);
  for (const [language, locale, direction] of [
    ['English', 'en', 'ltr'],
    ['Test: longer text', 'en-XA', 'ltr'],
    ['Test: right to left', 'ar-XB', 'rtl'],
  ] as const) {
    if (language !== 'English') await chooseLanguage(page, language);
    await expectLanguage(page, locale, direction);
    for (const fontSize of ['100%', '200%']) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      for (const button of await inUse(page).getByRole('button').all()) {
        const label = `${language}, ${fontSize}`;
        await button.press('Enter');
        await page.keyboard.press('F6');
        const action = toasts(page).getByRole('button');
        await expect(action, label).toBeFocused();
        const toast = toastIn(page);
        await expectShown(toast);
        await expect(toast, label).toBeInViewport({ ratio: 1 });
        const { x, width } = await box(toast);
        expect(x, label).toBeGreaterThanOrEqual(16);
        expect(x + width, label).toBeLessThanOrEqual(320 - 16);
        const cut = await toast.evaluate((element) =>
          [...element.querySelectorAll('*')].some((one) => one.scrollWidth > one.clientWidth),
        );
        expect(cut, label).toBe(false);
        const least = hasTouch ? 44 : 24;
        const size = await box(action);
        expect(Math.min(size.width, size.height), label).toBeGreaterThanOrEqual(least);
        await page.keyboard.press('Escape');
        await expect(toasts(page)).toBeEmpty();
      }
    }
  }
});

test('M00-06d, A11Y-01 a toast takes 180 ms to appear, and no time where motion is reduced', async ({
  page,
}) => {
  await openGallery(page);
  const move = () =>
    toastIn(page).evaluate((element) => {
      const { transitionProperty, transitionDuration } = getComputedStyle(element);
      return `${transitionProperty} ${transitionDuration}`;
    });
  await deleteBlock(page);
  expect(await move()).toBe('opacity, translate, transform 0.18s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await move()).toContain('none');
});
