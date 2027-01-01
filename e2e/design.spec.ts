// The design tokens and typefaces in the built app and on the page of the reference screens
// (docs/ux/design-system.md, M00-05 and M00-05b).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { z } from 'zod';
import { expectFonts } from './support/fonts.ts';
import { expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

const here = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

const colors = z.record(z.string(), z.string());
const { themes, forcedColors } = z
  .object({
    themes: z.record(
      z.string(),
      z.object({ scheme: z.string(), borderWidth: z.number(), color: colors }),
    ),
    forcedColors: colors,
  })
  .parse(JSON.parse(readFileSync(here('../packages/ui/tokens.json'), 'utf8')));

const CHOICES = ['automatic', 'light', 'dark', 'high-contrast', 'reading-room'] as const;
type Choice = (typeof CHOICES)[number];

/** The colour set a choice must give, by the rules in design-system.md ("Themes"). */
function expectedTheme(choice: Choice, dark: boolean, moreContrast: boolean): string {
  if (choice === 'reading-room') return 'reading-room';
  const half = choice === 'light' || choice === 'dark' ? choice : dark ? 'dark' : 'light';
  return choice === 'high-contrast' || moreContrast ? `contrast-${half}` : half;
}

/** What the page makes of the tokens after a choice, each colour as the browser resolves it. */
async function read(page: Page, choice: Choice, names: readonly string[]) {
  return page.evaluate(
    ({ choice, names }) => {
      const root = document.documentElement;
      if (choice === 'automatic') delete root.dataset['theme'];
      else root.dataset['theme'] = choice;
      const style = getComputedStyle(root);
      const canvas = document.createElement('canvas').getContext('2d');
      const solid = (value: string): string => {
        if (canvas === null) throw new Error('no 2D canvas');
        canvas.fillStyle = value;
        return canvas.fillStyle;
      };
      const raw = Object.fromEntries(
        names.map((name) => [name, style.getPropertyValue(`--color-${name}`).trim()]),
      );
      return {
        scheme: style.colorScheme,
        borderWidth: style.getPropertyValue('--border-width-default').trim(),
        raw,
        solid: Object.fromEntries(names.map((name) => [name, solid(raw[name] ?? '')])),
      };
    },
    { choice, names },
  );
}

/** Colours every theme gives as #RRGGBB, so that all browsers write them alike. */
const SOLID = Object.keys(forcedColors).filter((name) =>
  Object.values(themes).every(({ color }) => color[name]?.startsWith('#')),
);

test('M00-05 the choice of the user and the system’s settings give the theme', async ({ page }) => {
  expect(SOLID.length).toBeGreaterThan(20);
  await page.goto('/');
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const contrast of ['no-preference', 'more'] as const) {
      await page.emulateMedia({ colorScheme, contrast });
      for (const choice of CHOICES) {
        const name = expectedTheme(choice, colorScheme === 'dark', contrast === 'more');
        const theme = themes[name];
        const label = `${choice}, system ${colorScheme}, contrast ${contrast}`;
        const seen = await read(page, choice, SOLID);
        expect(seen.scheme, label).toBe(theme?.scheme);
        expect(seen.borderWidth, label).toBe(`${String(theme?.borderWidth)}px`);
        expect(seen.solid, label).toEqual(
          Object.fromEntries(SOLID.map((each) => [each, theme?.color[each]?.toLowerCase()])),
        );
      }
    }
  }
});

test('M00-05 a part of the page can have a theme of its own', async ({ page }) => {
  await page.goto('/');
  const seen = await page.evaluate(() => {
    document.documentElement.dataset['theme'] = 'dark';
    const part = document.createElement('section');
    part.dataset['theme'] = 'light';
    part.style.color = 'var(--color-ink)';
    document.body.append(part);
    const { color, colorScheme } = getComputedStyle(part);
    return { color, colorScheme, page: getComputedStyle(document.body).color };
  });
  // `ink` of the light theme inside the dark one.
  expect(seen).toEqual({
    color: 'rgb(29, 35, 48)',
    colorScheme: 'light',
    page: 'rgb(230, 228, 223)',
  });
});

test('M00-05 forced colours win over every theme', async ({ page }) => {
  await page.goto('/');
  const names = Object.keys(forcedColors);
  const expected = Object.fromEntries(
    names.map((name) => [name, forcedColors[name]?.toLowerCase()]),
  );
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const contrast of ['no-preference', 'more'] as const) {
      await page.emulateMedia({ colorScheme, contrast, forcedColors: 'active' });
      for (const choice of CHOICES) {
        const { raw } = await read(page, choice, names);
        const seen = Object.fromEntries(names.map((name) => [name, raw[name]?.toLowerCase()]));
        expect(seen, `${choice}, system ${colorScheme}, contrast ${contrast}`).toEqual(expected);
      }
    }
  }
});

/** The typefaces the page has loaded and those that failed, without the system's stand-ins. */
async function typefaces(page: Page) {
  await expectFonts(page);
  return page.evaluate(() => {
    const faces = [...document.fonts]
      .map(({ family, style, status }) => ({
        family: family.replaceAll(/["']/g, ''),
        style,
        status,
      }))
      .filter(({ family }) => !family.includes(' Fallback '));
    const of = (wanted: string): string[] => [
      ...new Set(
        faces
          .filter(({ status }) => status === wanted)
          .map(({ family, style }) => `${family} ${style}`),
      ),
    ];
    return { loaded: of('loaded').sort(), failed: of('error') };
  });
}

test('M00-05b the app serves its own typefaces, and only the script a page needs', async ({
  page,
}) => {
  const files: string[] = [];
  page.on('response', (response) => {
    const file = new URL(response.url()).pathname;
    if (!file.endsWith('.woff2')) return;
    files.push(file.replace(/^\/assets\//, '').replace(/-[\w-]{8}\.woff2$/, ''));
    expect(response.status(), file).toBe(200);
  });
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');

  expect(await typefaces(page)).toEqual({
    loaded: ['Atkinson Hyperlegible Next normal', 'Source Serif 4 normal'],
    failed: [],
  });
  expect(files.sort()).toEqual([
    'atkinson-hyperlegible-next-latin-wght-normal',
    'source-serif-4-latin-opsz-normal',
  ]);
});

test('M00-05b the licences of the typefaces lie next to the app', async ({ request }) => {
  const response = await request.get('/third-party-notices.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/^text\/plain/);
  const text = await response.text();
  for (const line of [
    '@fontsource-variable/atkinson-hyperlegible-next ',
    '@fontsource-variable/source-serif-4 ',
    '@fontsource/ibm-plex-mono ',
    'SIL OPEN FONT LICENSE Version 1.1',
    "Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source'",
    'IBM Corp. with Reserved Font Name "Plex"',
  ]) {
    expect(text).toContain(line);
  }
});

test('M00-05b the reference screens render with local typefaces and ask no other site', async ({
  page,
}) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('file:')) outside.push(request.url());
  });
  await page.goto(new URL('../docs/ux/reference/index.html', import.meta.url).href);

  expect(await typefaces(page)).toEqual({
    loaded: ['Atkinson Hyperlegible Next normal', 'Source Serif 4 italic', 'Source Serif 4 normal'],
    failed: [],
  });
  // Every property the page uses exists, so a renamed token shows here.
  const html = readFileSync(here('../docs/ux/reference/index.html'), 'utf8');
  const used = [...new Set([...html.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name ?? ''))];
  expect(used.length).toBeGreaterThan(20);
  const missing = await page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement);
    return names.filter((name) => style.getPropertyValue(name) === '');
  }, used);
  expect(missing).toEqual([]);
  expect(outside).toEqual([]);
});
