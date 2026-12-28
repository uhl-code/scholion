// The design system in docs/ux/design-system.md against packages/ui/tokens.json (M00-05): the tables
// hold the tokens' values, the contrasts are recomputed, and the rules hold in every theme.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sectionLines, tableRows } from '../markdown.ts';
import { REPO_ROOT } from '../workspace.ts';
import { contrast, over, type Rgb, rgb } from './contrast.ts';
import { readTokens, type ThemeName, THEMES } from './tokens.ts';

const FILE = 'docs/ux/design-system.md';
const markdown = readFileSync(path.join(REPO_ROOT, FILE), 'utf8');
const section = (heading: string): string[] => sectionLines(markdown, heading, FILE);
const tokens = readTokens();

const PIGMENTS = ['lapis', 'verdigris', 'rubric', 'orpiment', 'indigo', 'iron'];
const GROUNDS = ['gesso', 'vellum', 'vellum-raised'];

const names = (cell: string): string[] =>
  [...cell.matchAll(/`([a-z-]+)`/g)].map(([, name]) => name ?? '');

function value(theme: ThemeName, name: string): string {
  const found = tokens.themes[theme].color[name];
  if (found === undefined) throw new Error(`${theme} has no colour "${name}"`);
  return found;
}

const ratio = (theme: ThemeName, text: string, ground: string): number =>
  contrast(rgb(value(theme, text)), rgb(value(theme, ground)));

/** `hover`, `pressed` and their `filled-` variants: a share of a colour over a ground. */
function tinted(theme: ThemeName, state: string, ground: string): Rgb {
  const [, color = '', share] = /^([a-z-]+) (\d+)%$/.exec(value(theme, state)) ?? [];
  return over(rgb(value(theme, color)), Number(share) / 100, rgb(value(theme, ground)));
}

/** The same over the track of a segmented control, which is tinted with `hover` itself. */
function tintedTwice(theme: ThemeName, state: string, ground: string): Rgb {
  const [, color = '', share] = /^([a-z-]+) (\d+)%$/.exec(value(theme, state)) ?? [];
  return over(rgb(value(theme, color)), Number(share) / 100, tinted(theme, 'hover', ground));
}

/** A table cell as tokens.json writes it: `ink` at 5 % (`color-mix`) is "ink 5%". */
function asToken(cell: string): string {
  const [, color = '', share] = /^`([a-z-]+)` at (\d+) %/.exec(cell) ?? [];
  return share === undefined ? cell.replaceAll('`', '') : `${color} ${share}%`;
}

describe('the colours of the design system', () => {
  it('M00-05 light and dark in the tables are the tokens, and no token is missing there', () => {
    const rows = [
      ...tableRows(section('### Pigment palette')),
      ...tableRows(section('### State colours and washes')),
    ];
    for (const theme of ['light', 'dark'] as const) {
      const column = theme === 'light' ? 2 : 3;
      const documented = Object.fromEntries(
        rows.map((cells) => [asToken(cells[0] ?? ''), asToken(cells[column] ?? '')]),
      );
      expect(documented, theme).toEqual(tokens.themes[theme].color);
    }
  });

  it('M00-05 the reading room, high contrast and forced colours in the table are the tokens', () => {
    const rows = tableRows(section('### Themes'));
    const column = (index: number): Record<string, string> =>
      Object.fromEntries(
        rows.map((cells) => [asToken(cells[0] ?? ''), asToken(cells[index] ?? '')]),
      );
    expect(column(1)).toEqual(tokens.themes['reading-room'].color);
    expect(column(2)).toEqual(tokens.themes['contrast-light'].color);
    expect(column(3)).toEqual(tokens.themes['contrast-dark'].color);
    expect(column(4)).toEqual({ ...tokens.forcedColors, scrim: 'unchanged' });
  });
});

describe('the contrast of the design system', () => {
  const rows = tableRows(section('### Contrast (computed, WCAG 2.2)'));

  it('A11Y-01 token pairs meet their computed contrast', () => {
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const [pair = '', ...cells] of rows) {
      expect(cells, pair).toHaveLength(THEMES.length);
      THEMES.forEach((theme, index) => {
        const label = `${pair}, ${theme}`;
        if (pair === 'each pigment on its own wash') {
          const lowest = Math.min(...PIGMENTS.map((each) => ratio(theme, each, `${each}-wash`)));
          expect(cells[index], label).toBe(`≥ ${(Math.floor(lowest * 10) / 10).toFixed(1)}`);
          return;
        }
        const [texts = '', grounds = ''] = pair.split(' on ');
        const computed = names(grounds).map((ground) =>
          names(texts)
            .map((text) => ratio(theme, text, ground).toFixed(1))
            .join(', '),
        );
        expect(computed.join(''), label).not.toBe('');
        expect(cells[index], label).toBe(computed.join(' / '));
      });
    }
  });

  it.each(THEMES)('A11Y-01 text and controls keep their minimum in %s', (theme) => {
    const text = ['ink', 'ink-muted', ...PIGMENTS];
    const least = theme.startsWith('contrast-') ? 7 : 4.5;
    for (const ground of GROUNDS) {
      for (const each of text) {
        expect(ratio(theme, each, ground), `${each} on ${ground}`).toBeGreaterThanOrEqual(least);
      }
      for (const state of ['hover', 'pressed']) {
        for (const each of ['ink', 'ink-muted', 'lapis']) {
          expect(
            contrast(rgb(value(theme, each)), tinted(theme, state, ground)),
            `${each} on ${state} over ${ground}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const [each, state] of [
        ['ink-muted', 'hover'],
        ['ink', 'pressed'],
      ] as const) {
        expect(
          contrast(rgb(value(theme, each)), tintedTwice(theme, state, ground)),
          `${each} on ${state} in a segmented control over ${ground}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      // Boundaries of controls, WCAG 1.4.11; `lapis`, the focus ring, is among the texts above.
      expect(
        ratio(theme, 'line-strong', ground),
        `line-strong on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
    }
    for (const each of PIGMENTS) {
      const wash = `${each}-wash`;
      for (const name of [each, 'ink', 'ink-muted']) {
        expect(ratio(theme, name, wash), `${name} on ${wash}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(theme, each, 'selected'), `${each} glyph on selected`).toBeGreaterThanOrEqual(3);
    }
    for (const each of ['ink', 'ink-muted', 'lapis']) {
      expect(ratio(theme, each, 'selected'), `${each} on selected`).toBeGreaterThanOrEqual(4.5);
    }
    for (const ground of ['text-selection', 'orpiment-tint']) {
      expect(ratio(theme, 'ink', ground), `ink on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    // The entries of lists and menus: on the current one hover and press lie over `selected`, and what
    // takes something away is in `rubric`. No entry has two grounds in a menu, which has no current one.
    for (const state of ['hover', 'pressed']) {
      expect(
        contrast(rgb(value(theme, 'ink')), tinted(theme, state, 'selected')),
        `ink on ${state} over selected`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(rgb(value(theme, 'rubric')), tinted(theme, state, 'vellum-raised')),
        `rubric on ${state} over vellum-raised`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    // The filled buttons: the label stays readable, and each state can be told from the one before.
    for (const fill of ['lapis', 'rubric']) {
      const label = rgb(value(theme, 'on-lapis'));
      const states = [
        rgb(value(theme, fill)),
        tinted(theme, 'filled-hover', fill),
        tinted(theme, 'filled-pressed', fill),
      ];
      states.forEach((state, index) => {
        const name = `${fill}, state ${String(index)}`;
        expect(contrast(label, state), `on-lapis on ${name}`).toBeGreaterThanOrEqual(least);
        const before = states[index - 1];
        if (before !== undefined) expect(contrast(state, before), name).toBeGreaterThanOrEqual(1.1);
      });
    }
  });

  it('A11Y-01 the formula gives the values WCAG states', () => {
    expect(contrast(rgb('#000000'), rgb('#FFFFFF'))).toBeCloseTo(21, 10);
    expect(contrast(rgb('#777777'), rgb('#FFFFFF'))).toBeCloseTo(4.478, 3);
    expect(contrast(rgb('#FFFFFF'), rgb('#FFFFFF'))).toBe(1);
  });
});

describe('type, space and motion of the design system', () => {
  const numbers = (text: string, pattern: RegExp): number[] =>
    [...text.matchAll(pattern)].map(([, number]) => Number(number));
  const line = (heading: string, start: string): string => {
    const found = section(heading).find((each) => each.startsWith(start));
    if (found === undefined) throw new Error(`${FILE}: "${heading}" has no line "${start}"`);
    return found;
  };

  it('M00-05 the type scale in the table is the tokens', () => {
    const documented = tableRows(section('### Scale')).flatMap(
      ([token = '', , sizes = '', weight = '']) => {
        // "`write-h1` … `write-h4`" with four sizes, or one token with one size or two.
        const pairs = [...sizes.matchAll(/(\d+) \/ (\d+)( phone)?/g)].map(
          ([, size, line, phone]) => ({
            size: Number(size),
            line: Number(line),
            phone: phone !== undefined,
          }),
        );
        const levels = /^`write-h1` … `write-h4`$/.test(token);
        const each = levels ? ['write-h1', 'write-h2', 'write-h3', 'write-h4'] : [asToken(token)];
        return each.map((name, index) => {
          const { size, line } = pairs[index] ?? { size: 0, line: 0 };
          const phone = pairs.find((pair) => pair.phone);
          const differs = phone !== undefined && (phone.size !== size || phone.line !== line);
          return [
            name,
            {
              size,
              line,
              // The first weight is the default, a second one is for emphasis.
              weight: Number.parseInt(weight, 10),
              ...(differs ? { phone: { size: phone.size, line: phone.line } } : {}),
            },
          ] as const;
        });
      },
    );
    expect(Object.fromEntries(documented)).toEqual(tokens.text);
  });

  it('M00-05 radii, layers, breakpoints, durations and curves are the tokens', () => {
    expect(numbers(line('### Shape', '- Radius by hierarchy'), /(\d+) px/g)).toEqual(
      Object.values(tokens.radius),
    );
    expect(numbers(line('### Shape', '- Layers'), / (\d+)/g)).toEqual(Object.values(tokens.layer));
    expect(numbers(section('### Breakpoints').join('\n'), /(\d{3,4})/g)).toEqual(
      Object.values(tokens.breakpoints),
    );
    expect(numbers(line('## Motion', '- **Durations**'), /(\d+) ms/g)).toEqual(
      Object.values(tokens.duration),
    );
    const curves = [...line('## Motion', '- **Easing**').matchAll(/cubic-bezier\(([^)]+)\)/g)];
    expect(curves.map(([, curve = '']) => curve.split(',').map(Number))).toEqual(
      Object.values(tokens.ease),
    );
  });

  it('M00-05 the shadows are the tokens', () => {
    const [light = '', dark = ''] = line('### Shape', '- Elevation').split('Dark:');
    const quoted = (text: string): string[] =>
      [...text.matchAll(/`(0 [^`]+)`/g)].map(([, shadow]) => shadow ?? '');
    expect(quoted(light)).toEqual(Object.values(tokens.themes.light.shadow));
    expect(quoted(dark)).toEqual(Object.values(tokens.themes.dark.shadow));
  });
});
