// Screen comparison for the specs in e2e/visual/ (docs/tech/quality.md#visual-tests). The visual
// projects fix everything that would make two runs differ: browsers from Playwright's container
// (ADR-0015), scale 1, reduced motion; the configuration adds CSS pixels, stopped animations and a
// hidden caret. This helper adds what a project cannot: every font has loaded, none failed.
import { expect, type Locator, type Page } from '@playwright/test';
import { expectFonts } from './fonts.ts';
import { VISUAL_PREFIX } from './projects.ts';
import { test } from './test.ts';

export interface ScreenOptions {
  /** The visible window only; by default the whole page. */
  readonly viewportOnly?: boolean;
  /** This part of the page instead of all of it, with the 8 px around it, where focus rings lie. */
  readonly part?: Locator;
  /** Parts that legitimately change between runs (a clock, a random ID), painted over. */
  readonly mask?: readonly Locator[];
}

/** File names stay portable and readable: `gallery-button-dark`. */
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Where a part lies on the page, in whole pixels. It is moved onto the next one first: line heights
 * have fractions, and with them any change further up would change the picture of this part.
 */
const around = (part: Locator) =>
  part.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error('Only a part in HTML can be compared.');
    element.style.position = 'relative';
    element.style.top = '';
    const start = element.getBoundingClientRect().top + scrollY;
    element.style.top = `${String(Math.round(start) - start)}px`;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const x = Math.max(0, Math.floor(left + scrollX) - 8);
    const y = Math.max(0, Math.floor(top + scrollY) - 8);
    const width = Math.min(document.documentElement.clientWidth, Math.ceil(right) + 8) - x;
    return { x, y, width, height: Math.ceil(bottom + scrollY) + 8 - y };
  });

const failedFonts = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const failed: string[] = [];
    document.fonts.forEach((face) => {
      // The stand-ins (font-stand-ins.css) name fonts of several systems; no system has all of them.
      if (face.family.includes(' Fallback ')) return;
      if (face.status === 'error') failed.push(`${face.family} ${face.style} ${face.weight}`);
    });
    return failed;
  });

/** Compares the page with its baseline `<name>.png` of the current visual project. */
export async function expectScreen(
  page: Page,
  name: string,
  options: ScreenOptions = {},
): Promise<void> {
  const project = test.info().project.name;
  if (!project.startsWith(VISUAL_PREFIX)) {
    throw new Error(
      `expectScreen compares screens only in the visual projects, whose browsers run in Playwright's container (ADR-0015); "${project}" is not one. Put the spec in e2e/visual/.`,
    );
  }
  if (!NAME.test(name)) {
    throw new Error(`Screen names are lowercase words joined by hyphens, not "${name}".`);
  }
  await expectFonts(page);
  // Asked again for a while: WebKit reports `error` for a font that takes a moment longer, until it has
  // arrived after all.
  await expect
    .poll(() => failedFonts(page), { message: 'fonts that failed to load', timeout: 2000 })
    .toEqual([]);
  const reducedMotion = await page.evaluate(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  expect(reducedMotion, 'the page prefers reduced motion').toBe(true);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    fullPage: options.viewportOnly !== true,
    ...(options.mask === undefined ? {} : { mask: [...options.mask] }),
    ...(options.part === undefined ? {} : { clip: await around(options.part) }),
  });
}
