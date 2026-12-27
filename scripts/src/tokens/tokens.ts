// The design tokens as packages/ui/tokens.json holds them (docs/ux/design-system.md). A spelling
// mistake or a colour that one theme lacks stops the generator instead of reaching a screen.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';

export const UI = path.join(REPO_ROOT, 'packages/ui');

/**
 * The colour sets, in the order of the tables in design-system.md. `contrast-light` and
 * `contrast-dark` are the two halves of the theme "High contrast".
 */
export const THEMES = ['light', 'dark', 'reading-room', 'contrast-light', 'contrast-dark'] as const;
export type ThemeName = (typeof THEMES)[number];

const name = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
/** `#RRGGBB`, `rgba(r,g,b,.a)`, `transparent`, or a share of `ink` or `on-lapis` over whatever lies below. */
const color = z
  .string()
  .regex(/^(?:#[0-9A-F]{6}|rgba\([\d.,]+\)|transparent|(?:ink|on-lapis) \d+%)$/);
/** What the user's system defines under `forced-colors: active` (CSS Color 4, system colours). */
const systemColor = z.enum(['Canvas', 'CanvasText', 'GrayText', 'LinkText', 'Highlight']);
const pixels = z.number().positive();
/** Offsets, blur and colour; the generator puts these strings into a stylesheet as they are. */
const shadow = z.string().regex(/^(?:none|[\d px.,()rgba]+)$/);

const theme = z.strictObject({
  scheme: z.enum(['light', 'dark']),
  borderWidth: pixels,
  shadow: z.strictObject({ popover: shadow, dialog: shadow }),
  color: z.record(name, color),
});

const size = z.strictObject({ size: pixels, line: pixels });
const style = z.enum(['normal', 'italic']);
const weight = z.string().regex(/^\d{3}(?: \d{3})?$/);
/** The name of a font: no quote or backslash, which could end the string in the stylesheet. */
const fontName = z.string().regex(/^[\w -]+$/);

const font = z.strictObject({
  family: fontName,
  /** The npm package with the files, and their names in its folder `files/`. */
  package: z.string().regex(/^(?:@[a-z0-9-]+\/)?[a-z0-9-]+$/),
  files: z
    .string()
    .regex(/^[a-z0-9{}-]+$/)
    .includes('{subset}')
    .includes('{style}'),
  weight,
  styles: z.array(style).nonempty(),
  /** Height above and depth below the baseline, in em (the font's `hhea` table). */
  ascent: pixels,
  descent: pixels,
  /** Fonts of the user's system that stand in while the file loads, made as wide and as high. */
  fallbacks: z.array(
    z.strictObject({
      name: fontName,
      faces: z
        .array(
          z.strictObject({
            style,
            weight,
            /** Full names and PostScript names; the first one the system has is taken. */
            local: z.array(fontName).nonempty(),
            /** Width of a text in the typeface, divided by its width in the stand-in. */
            widthRatio: pixels,
          }),
        )
        .nonempty(),
    }),
  ),
  generic: z.array(z.string().regex(/^[a-z-]+$/)).nonempty(),
});
export type Font = z.infer<typeof font>;

const tokensSchema = z
  .strictObject({
    themes: z.strictObject({
      light: theme,
      dark: theme,
      'reading-room': theme,
      'contrast-light': theme,
      'contrast-dark': theme,
    }),
    forcedColors: z.record(name, systemColor),
    fonts: z.strictObject({ ui: font, writing: font, code: font }),
    text: z.record(
      z.string().regex(/^(?:ui|write)-[a-z0-9]+$/),
      size.extend({ weight: pixels, phone: size.optional() }),
    ),
    /** Weights of the interface typeface, for text that differs from its step of the scale. */
    weight: z.record(name, pixels),
    breakpoints: z.strictObject({ tablet: pixels, desktop: pixels, wide: pixels }),
    spacing: pixels,
    radius: z.record(name, pixels),
    duration: z.record(name, pixels),
    ease: z.record(name, z.tuple([z.number(), z.number(), z.number(), z.number()])),
    layer: z.record(name, z.number().int()),
  })
  .superRefine(({ themes, forcedColors }, context) => {
    const names = Object.keys(themes.light.color);
    for (const theme of THEMES) {
      const own = Object.keys(themes[theme].color);
      const different = [
        ...names.filter((each) => !own.includes(each)),
        ...own.filter((each) => !names.includes(each)),
      ];
      if (different.length > 0) {
        context.addIssue(`${theme} and light do not both have: ${different.join(', ')}`);
      }
    }
    // The scrim stays translucent; everything else becomes a colour of the system.
    const open = names.filter((each) => each !== 'scrim' && forcedColors[each] === undefined);
    const unknown = Object.keys(forcedColors).filter((each) => !names.includes(each));
    if (open.length + unknown.length > 0) {
      context.addIssue(`forcedColors: missing or unknown: ${[...open, ...unknown].join(', ')}`);
    }
  });
export type Tokens = z.infer<typeof tokensSchema>;

export function parseTokens(json: string): Tokens {
  return tokensSchema.parse(JSON.parse(json));
}

export function readTokens(): Tokens {
  return parseTokens(readFileSync(path.join(UI, 'tokens.json'), 'utf8'));
}
