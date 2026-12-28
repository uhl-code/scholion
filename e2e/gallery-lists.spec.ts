// The selects and menus of packages/ui in the gallery, in real browsers (docs/ux/components.md,
// "Select" and "Popover and menu", M00-06a).
import type { Locator, Page } from '@playwright/test';
import { component, look, openGallery, specimen } from './support/gallery.ts';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

const quiet = (page: Page, caption = 'default') =>
  specimen(component(page, 'Select'), 'Beside other actions', caption, 'button');
const field = (page: Page, caption = 'default') =>
  specimen(component(page, 'Select'), 'In a form', caption, 'button');
const menuButton = (page: Page, name = 'Block') =>
  component(page, 'Menu').getByRole('button', { name, exact: true });

/** The list or menu over the page; those that the gallery holds open are inert behind it. */
const open = (page: Page) => page.getByRole('dialog');
const entry = (page: Page, name: string) =>
  open(page).locator('[role=option], [role=menuitem]').filter({ hasText: name });
/** An entry of a list that the gallery holds open, in the state that its caption names. */
const heldEntry = (page: Page, part: 'Select' | 'Menu', caption: string, name: string) =>
  specimen(component(page, part), 'Held open', caption, '[role=option], [role=menuitem]').filter({
    hasText: name,
  });

const use = (control: Locator, hasTouch: boolean) => (hasTouch ? control.tap() : control.click());

for (const forcedColors of ['none', 'active'] as const) {
  const colors = forcedColors === 'none' ? 'the theme' : 'forced colours';

  test(`M00-06a the gallery shows hover and press of a select as the pointer brings them about, in ${colors}`, async ({
    page,
    hasTouch,
  }) => {
    if (hasTouch) return;
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    for (const [name, select] of [
      ['a quiet select', quiet],
      ['a select in a form', field],
    ] as const) {
      const control = select(page);
      const resting = await look(control);
      const hovered = await look(select(page, 'hover'));
      const pressed = await look(select(page, 'pressed'));
      expect(hovered, `${name}: hover shows`).not.toEqual(resting);
      expect(pressed, `${name}: a press shows`).not.toEqual(resting);
      await control.hover();
      await expect.poll(() => look(control), `${name}: hover`).toEqual(hovered);
      // The list opens with the press and keeps the button pressed, but no longer moved.
      await page.mouse.down();
      await expect(open(page)).toBeVisible();
      await expect
        .poll(() => look(control), `${name}: open`)
        .toEqual({ ...pressed, moved: 'none' });
      await page.mouse.up();
      await page.keyboard.press('Escape');
      await expect(open(page)).toHaveCount(0);
    }
  });

  test(`M00-06a the gallery shows the entries of open lists as the pointer brings their states about, in ${colors}`, async ({
    page,
    hasTouch,
  }) => {
    if (hasTouch) return;
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    for (const [part, button, names] of [
      ['Select', quiet(page), ['Footnotes', 'Author and year']],
      ['Menu', menuButton(page), ['Duplicate', 'Delete']],
    ] as const) {
      const states = [];
      for (const name of names) {
        states.push({
          name,
          resting: await look(heldEntry(page, part, 'default', name)),
          hovered: await look(heldEntry(page, part, 'hover', name)),
          pressed: await look(heldEntry(page, part, 'pressed', name)),
        });
      }
      await button.click();
      for (const { name, resting, hovered, pressed } of states) {
        const real = entry(page, name);
        await page.mouse.move(1, 1);
        await expect.poll(() => look(real), `${name}: at rest`).toEqual(resting);
        expect(hovered, `${name}: hover shows`).not.toEqual(resting);
        await real.hover();
        await expect.poll(() => look(real), `${name}: hover`).toEqual(hovered);
        await page.mouse.down();
        await expect.poll(() => look(real), `${name}: press`).toEqual(pressed);
        await page.mouse.move(1, 1);
        await page.mouse.up();
      }
      await page.keyboard.press('Escape');
      await expect(open(page)).toHaveCount(0);
    }
  });

  test(`A11Y-02 the gallery shows the focus of selects and entries as the keyboard brings it about, in ${colors}`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors });
    await openGallery(page);
    const focused = {
      quiet: await look(quiet(page, 'focus')),
      field: await look(field(page, 'focus')),
      option: await look(heldEntry(page, 'Select', 'focus', 'Author and year')),
      action: await look(heldEntry(page, 'Menu', 'focus', 'Duplicate')),
    };
    for (const { outline } of Object.values(focused))
      expect(outline).toMatch(/^2px solid .+ -?2px$/);
    // From here on the browser counts every focus as one of the keyboard.
    await page.keyboard.press('Tab');
    await quiet(page).focus();
    await expect.poll(() => look(quiet(page))).toEqual(focused.quiet);
    await field(page).focus();
    await expect.poll(() => look(field(page))).toEqual(focused.field);
    await page.keyboard.press('Enter');
    await expect.poll(() => look(entry(page, 'Author and year'))).toEqual(focused.option);
    await page.keyboard.press('Escape');
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => look(entry(page, 'Duplicate'))).toEqual(focused.action);
  });
}

test('A11Y-02 a menu needs only the keyboard, keeps the focus while it is open and gives it back', async ({
  page,
}) => {
  await openGallery(page);
  await page.keyboard.press('Tab');
  const status = component(page, 'Menu').getByRole('status');
  for (const name of ['Block', 'More actions']) {
    const button = menuButton(page, name);
    await button.focus();
    await page.keyboard.press('ArrowUp');
    await expect(entry(page, 'Delete'), 'opened from below').toBeFocused();
    await page.keyboard.press('Escape');
    await expect(open(page)).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(entry(page, 'Duplicate')).toBeFocused();
    // The focus stays in the menu: the page behind it is inert.
    for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      await expect(open(page).locator(':focus'), key).toHaveCount(1);
    }
    await page.keyboard.press('Home');
    await expect(entry(page, 'Duplicate')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Move to another section')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Delete'), 'past the disabled entry').toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Duplicate'), 'round to the first').toBeFocused();
    await page.keyboard.type('mov');
    await expect(entry(page, 'Move to another section'), 'found by its letters').toBeFocused();
    await page.keyboard.press('Enter');
    await expect(open(page)).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(status).toHaveText('Move to another section');

    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('Duplicate');
    await expect(button).toBeFocused();
  }
});

test('A11Y-02 a select in a form needs only the keyboard, and its list keeps the focus', async ({
  page,
}) => {
  await openGallery(page);
  await page.keyboard.press('Tab');
  const select = field(page);
  await expect(select).toHaveAccessibleName('Citations Author and year');
  await expect(select).toHaveAccessibleDescription('For the whole project');
  await select.focus();
  await page.keyboard.press('Enter');
  await expect(entry(page, 'Author and year')).toBeFocused();
  for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect(open(page).locator(':focus'), key).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(open(page)).toHaveCount(0);
  await expect(select).toBeFocused();
  await expect(select).toHaveAccessibleName('Citations Author and year');

  await page.keyboard.press('ArrowDown');
  await expect(entry(page, 'Author and year')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown');
  await expect(entry(page, 'Numbers'), 'the list ends, unlike a menu').toBeFocused();
  await page.keyboard.press('Enter');
  await expect(select).toBeFocused();
  await expect(select).toHaveAccessibleName('Citations Numbers');
});

test('M00-06a a menu and a select work by touch or mouse, and a press beside them closes them', async ({
  page,
  hasTouch,
}) => {
  await openGallery(page);
  await use(menuButton(page, 'More actions'), hasTouch);
  await use(entry(page, 'Delete'), hasTouch);
  await expect(open(page)).toHaveCount(0);
  await expect(component(page, 'Menu').getByRole('status')).toHaveText('Delete');

  await use(field(page), hasTouch);
  await use(entry(page, 'Footnotes'), hasTouch);
  await expect(field(page)).toHaveAccessibleName('Citations Footnotes');
  for (const button of [menuButton(page), quiet(page)]) {
    await use(button, hasTouch);
    await expect(open(page)).toBeVisible();
    await (hasTouch ? page.touchscreen.tap(2, 300) : page.mouse.click(2, 300));
    await expect(open(page)).toHaveCount(0);
  }
});

test('A11Y-02 an open menu has a name in Chromium, which takes none from an inert page', async ({
  page,
  browserName,
  hasTouch,
}) => {
  // Only Chromium shows its accessibility tree; Playwright and axe work names out themselves.
  if (browserName !== 'chromium') return;
  await openGallery(page);
  await menuButton(page).press('Enter');
  await expect(entry(page, 'Delete')).toBeVisible();
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const shown = nodes
    .filter((node) => !node.ignored)
    .map(({ role, name, description }) =>
      [role, name, description].map((part) => String(part?.value ?? '')),
    );
  expect(shown).toContainEqual(['dialog', 'Block', '']);
  expect(shown).toContainEqual(['menu', 'Block', '']);
  // The keys are shown and read where a mouse or a trackpad is at hand.
  expect(shown).toContainEqual(['menuitem', hasTouch ? 'Delete' : 'Delete Del', '']);
});

test('M00-06a, A11Y-01 a list fades in for 180 ms, not where motion is reduced, and is gone at once', async ({
  page,
}) => {
  await openGallery(page);
  // Asked of the style: a slow computer may report the start after the end.
  await page.evaluate(() => {
    addEventListener('transitionrun', ({ target }) => {
      if (!(target instanceof HTMLElement) || target.role !== 'dialog') return;
      document.body.dataset['fade'] = getComputedStyle(target).transitionDuration;
    });
  });
  const body = page.locator('body');
  await menuButton(page).press('Enter');
  await expect(body).toHaveAttribute('data-fade', '0.18s');
  await expect(open(page)).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(open(page)).toHaveCount(0);

  // Closed again while it still fades in: whoever goes on typing does so where the focus is back.
  // Its fade takes a minute here, so a list that waited for the end would stay.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--duration-popover', '60s');
  });
  await menuButton(page).press('Enter');
  await expect(body).toHaveAttribute('data-fade', '60s');
  await expect(entry(page, 'Duplicate')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open(page)).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await body.evaluate((element) => {
    delete element.dataset['fade'];
  });
  await menuButton(page).press('Enter');
  await expect(entry(page, 'Duplicate')).toBeFocused();
  await expect(open(page)).toHaveCSS('opacity', '1');
  await expect(body).not.toHaveAttribute('data-fade');
});

/** The page has not scrolled for ten frames. */
const standsStill = (page: Page) =>
  page.evaluate(async () => {
    let still = 0;
    while (still < 10) {
      const before = scrollY;
      await new Promise(requestAnimationFrame);
      still = scrollY === before ? still + 1 : 0;
    }
  });

const sides = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  });

for (const fontSize of ['100%', '200%']) {
  test(`A11Y-01 open lists fit a window of 320 px, with entries for a finger, text at ${fontSize}`, async ({
    page,
    hasTouch,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openGallery(page);
    for (const [language, locale, direction] of [
      ['English', 'en', 'ltr'],
      ['Test: longer text', 'en-XA', 'ltr'],
      ['Test: right to left', 'ar-XB', 'rtl'],
    ] as const) {
      if (language !== 'English') await chooseLanguage(page, language);
      await expectLanguage(page, locale, direction);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, fontSize);
      const buttons = component(page, 'Menu').getByRole('group', { name: 'In use' });
      for (const button of [buttons.getByRole('button').first(), quiet(page), field(page)]) {
        // WebKit moves a focused control into the middle of the window, but only some frames later.
        await button.focus();
        await standsStill(page);
        await button.press('Enter');
        const entries = open(page).locator('[role=option], [role=menuitem]');
        await expect(entries.first()).toBeVisible();
        // React Aria keeps it out of sight until it has found its place.
        await expect(open(page)).toHaveCSS('opacity', '1');
        const [list, control] = [await sides(open(page)), await sides(button)];
        expect(list.left, language).toBeGreaterThanOrEqual(8);
        expect(list.right, language).toBeLessThanOrEqual(312);
        expect(list.top, language).toBeGreaterThanOrEqual(8);
        expect(list.bottom, language).toBeLessThanOrEqual(560);
        expect(list.right - list.left, language).toBeGreaterThanOrEqual(
          Math.floor(control.right - control.left),
        );
        const gap = list.top > control.top ? list.top - control.bottom : control.top - list.bottom;
        // React Aria places it on whole pixels.
        expect(Math.abs(gap - 4), `${language}: below or above the control`).toBeLessThan(1);
        const sizes = await entries.evaluateAll((all) =>
          all.map((one) => ({
            height: one.getBoundingClientRect().height,
            cut: one.scrollWidth > one.clientWidth,
          })),
        );
        for (const { height, cut } of sizes) {
          expect(height, language).toBeGreaterThanOrEqual(hasTouch ? 44 : 32);
          expect(cut, language).toBe(false);
        }
        await page.keyboard.press('Escape');
        await expect(open(page)).toHaveCount(0);
      }
    }
  });
}

test('A11Y-01 the current entry is in view in a window as low as at a zoom of 400 %', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await openGallery(page);
  await page.keyboard.press('Tab');
  const language = page.getByRole('banner').getByRole('button');
  for (const button of [menuButton(page), quiet(page), field(page), language]) {
    await button.focus();
    await standsStill(page);
    await page.keyboard.press('Enter');
    await expect(open(page)).toHaveCSS('opacity', '1');
    for (const key of ['End', 'Home']) {
      await page.keyboard.press(key);
      const last = open(page).locator('[role=option], [role=menuitem]');
      await expect(key === 'End' ? last.last() : last.first()).toBeFocused();
      await expect
        .poll(async () => {
          const [list, current] = [await sides(open(page)), await sides(page.locator(':focus'))];
          return (
            list.top >= 8 &&
            list.bottom <= 248 &&
            current.top >= list.top &&
            current.bottom <= list.bottom
          );
        }, key)
        .toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(open(page)).toHaveCount(0);
  }
});
