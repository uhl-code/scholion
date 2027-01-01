// `pnpm tokens:generate` (M00-05): the stylesheets in the repository are what the token file gives.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { themeCss, tokensCss } from './css.ts';
import { fontsCss, fontStandInsCss, unicodeRanges } from './fonts.ts';
import { generateStylesheets } from './generate.ts';
import { parseTokens, readTokens, UI } from './tokens.ts';

const source = readFileSync(path.join(UI, 'tokens.json'), 'utf8');

interface Raw {
  themes: Record<'light' | 'dark', { color: Record<string, string> }>;
  forcedColors: Record<string, string>;
}

/** tokens.json after a change to the parsed content. */
function changed(change: (tokens: Raw) => void): string {
  const json = JSON.parse(source) as Raw;
  change(json);
  return JSON.stringify(json);
}

describe('the generated stylesheets', () => {
  it('M00-05 are deterministic and the same as in the repository', async () => {
    const first = await generateStylesheets(readTokens());
    expect(await generateStylesheets(readTokens())).toEqual(first);
    expect(first.size).toBe(4);
    for (const [file, css] of first) {
      expect(
        readFileSync(file, 'utf8') === css,
        `${path.relative(REPO_ROOT, file)} is out of date: run pnpm tokens:generate`,
      ).toBe(true);
    }
  });

  it('M00-05 define every property once in each rule, and every colour in every theme', () => {
    const rules = [...tokensCss(readTokens()).matchAll(/([^{}]+)\{([^{}]+)\}/g)];
    const themes = rules.filter(([, , body]) => body?.includes('color-scheme:'));
    // light; dark automatic and chosen; reading room; high contrast twice; more contrast three times
    expect(themes).toHaveLength(9);
    const properties = (body = ''): string[] =>
      [...body.matchAll(/(?:^|\n)([\w-]+):/g)].map(([, name]) => name ?? '');
    for (const [, selector, body] of rules) {
      expect(new Set(properties(body)).size, selector).toBe(properties(body).length);
    }
    for (const [, selector, body] of themes) {
      expect(properties(body), selector).toEqual(properties(themes[0]?.[2]));
    }
  });
});

describe('the theme for Tailwind', () => {
  const tokens = readTokens();
  const theme = new Map(
    [...themeCss(tokens).matchAll(/[{;]\s*(--[\w-]+):\s*([^;}]+)/g)].map(
      ([, name = '', value = '']) => [name, value.trim()],
    ),
  );

  it('M00-05a hands on every property of tokens.css and invents none', () => {
    const properties = new Set(
      [...tokensCss(tokens).matchAll(/[{;]\s*(--[\w-]+):/g)].map(([, name = '']) => name),
    );
    const handedOn = [...theme.values()].flatMap((value) => /^var\((.+)\)$/.exec(value)?.[1] ?? []);
    expect(properties.size).toBeGreaterThan(80);
    expect(handedOn.sort()).toEqual([...properties].sort());
  });

  it('M00-05a uses the names under which Tailwind looks for them', () => {
    expect(theme.get('--color-ink')).toBe('var(--color-ink)');
    expect(theme.get('--z-index-bar')).toBe('var(--layer-bar)');
    expect(theme.get('--transition-duration-state')).toBe('var(--duration-state)');
    expect(theme.get('--default-border-width')).toBe('var(--border-width-default)');
    expect([...theme.keys()].filter((name) => /^--(?:layer|duration)-/.test(name))).toEqual([]);
  });

  it('M00-05a writes breakpoints as numbers, which a media query needs', () => {
    expect(theme.get('--breakpoint-tablet')).toBe('600px');
    expect(theme.get('--breakpoint-desktop')).toBe('1024px');
    expect(theme.get('--breakpoint-wide')).toBe('1440px');
  });
});

describe('the stylesheets of the fonts', () => {
  const tokens = readTokens();

  it('M00-07b only one names font files, because Safari would wait for them with the first paint', () => {
    expect(fontStandInsCss(tokens)).toContain("src: local('Arial')");
    expect(fontStandInsCss(tokens)).not.toMatch(/url\(/);
    expect(fontsCss(tokens)).not.toMatch(/local\(/);
  });
});

describe('the unicode ranges of a font package', () => {
  it('M00-05b nothing but ranges gets into the stylesheet', () => {
    expect(unicodeRanges.safeParse({ latin: 'U+0000-00FF,U+0131' }).success).toBe(true);
    for (const ranges of [
      { latin: "U+0;} body { background: url('https://example.com/x'); } a {" },
      { "x') format('woff2'), url('https://example.com/x": 'U+0' },
    ]) {
      expect(unicodeRanges.safeParse(ranges).success).toBe(false);
    }
  });
});

describe('the token file', () => {
  it('M00-05 must give every colour in every theme', () => {
    const json = changed((tokens) => {
      delete tokens.themes.dark.color['rubric'];
    });
    expect(() => parseTokens(json)).toThrow('dark and light do not both have: rubric');
  });

  it('M00-05 must map every colour to one of the system, and no other', () => {
    const json = changed((tokens) => {
      delete tokens.forcedColors['ink'];
      tokens.forcedColors['inkk'] = 'CanvasText';
    });
    expect(() => parseTokens(json)).toThrow('forcedColors: missing or unknown: ink, inkk');
  });

  it.each(['#1d2330', 'red', '#FFF', 'ink 5', 'url(https://example.com)'])(
    'M00-05 refuses the colour %s',
    (color) => {
      const json = changed((tokens) => {
        tokens.themes.light.color['ink'] = color;
      });
      expect(() => parseTokens(json)).toThrow();
    },
  );
});
