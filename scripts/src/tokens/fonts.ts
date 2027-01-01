// packages/ui/src/fonts.css: the font files of the npm packages, one per script, which a browser
// loads only for characters it shows; font-stand-ins.css: the fonts of the user's system that take
// their place until then. Two stylesheets, because Safari paints nothing as long as the page knows a
// font file that has not loaded, needed or not: so the first stylesheet must not name any.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { fallbackFamily } from './css.ts';
import { type Font, type Tokens, UI } from './tokens.ts';

const HEADER = `/* Generated from packages/ui/tokens.json by \`pnpm tokens:generate\`. Do not edit.
   Typefaces, scripts and stand-ins: docs/ux/design-system.md, "Typography". */`;

const face = (lines: readonly (readonly [string, string])[]): string =>
  ['@font-face {', ...lines.map(([name, value]) => `  ${name}: ${value};`), '}'].join('\n');

/** A package's `unicode.json`: it comes from npm and goes into our stylesheet, so nothing else passes. */
export const unicodeRanges = z.record(
  z.string().regex(/^[a-z0-9-]+$/),
  z.string().regex(/^U\+[0-9A-F]+(?:-[0-9A-F]+)?(?:,\s*U\+[0-9A-F]+(?:-[0-9A-F]+)?)*$/i),
);

const percent = (value: number): string => `${String(Number((value * 100).toFixed(2)))}%`;

function webFaces({ family, package: id, files, weight, styles }: Font): string[] {
  // Relative, so that the page of the reference screens finds them without a bundler too.
  const folder = `../node_modules/${id}`;
  const ranges = unicodeRanges.parse(
    JSON.parse(readFileSync(path.join(UI, 'src', folder, 'unicode.json'), 'utf8')),
  );
  return styles.flatMap((style) =>
    Object.entries(ranges).map(([subset, range]) => {
      const file = `${files.replace('{subset}', subset).replace('{style}', style)}.woff2`;
      const url = `${folder}/files/${file}`;
      if (!existsSync(path.join(UI, 'src', url))) throw new Error(`${id} has no file ${file}`);
      return face([
        ['font-family', `'${family}'`],
        ['font-style', style],
        ['font-weight', weight],
        ['font-display', 'swap'],
        ['src', `url('${url}') format('woff2')`],
        ['unicode-range', range],
      ]);
    }),
  );
}

/**
 * `size-adjust` scales everything of the stand-in, its height included, so the height of the web
 * font is divided by the same number.
 */
function fallbackFaces({ family, ascent, descent, fallbacks }: Font): string[] {
  return fallbacks.flatMap(({ name, faces }) =>
    faces.map(({ style, weight, local, widthRatio }) =>
      face([
        ['font-family', `'${fallbackFamily(family, name)}'`],
        ['font-style', style],
        ['font-weight', weight],
        ['src', local.map((each) => `local('${each}')`).join(', ')],
        ['size-adjust', percent(widthRatio)],
        ['ascent-override', percent(ascent / widthRatio)],
        ['descent-override', percent(descent / widthRatio)],
        ['line-gap-override', '0%'],
      ]),
    ),
  );
}

export const fontsCss = ({ fonts }: Tokens): string =>
  [HEADER, ...Object.values(fonts).flatMap(webFaces)].join('\n\n');

export const fontStandInsCss = ({ fonts }: Tokens): string =>
  [HEADER, ...Object.values(fonts).flatMap(fallbackFaces)].join('\n\n');
