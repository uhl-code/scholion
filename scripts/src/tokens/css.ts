// packages/ui/src/tokens.css from the tokens, and theme.css, which hands them on to Tailwind. The
// names follow Tailwind's (`--color-*`, `--text-*` with its line height and weight).
import type { ThemeName, Tokens } from './tokens.ts';

const HEADER = `/* Generated from packages/ui/tokens.json by \`pnpm tokens:generate\`. Do not edit.
   What the tokens mean and where each is used: docs/ux/design-system.md. */`;

type Declarations = readonly (readonly [property: string, value: string])[];

function rule(selectors: readonly string[], declarations: Declarations, media?: string): string {
  const lines = declarations.map(([property, value]) => `${property}: ${value};`);
  const block = `${selectors.join(', ')} {${lines.join('\n')}}`;
  return media === undefined ? block : `@media ${media} {${block}}`;
}

function colorValue(value: string, colors: Readonly<Record<string, string>>): string {
  const [, name = '', share] = /^([a-z-]+) (\d+%)$/.exec(value) ?? [];
  if (share === undefined) return value;
  return `color-mix(in srgb, ${colors[name] ?? ''} ${share}, transparent)`;
}

function themeDeclarations(tokens: Tokens, name: ThemeName): Declarations {
  const { scheme, borderWidth, shadow, color } = tokens.themes[name];
  return [
    ['color-scheme', scheme],
    ...Object.entries(color).map(
      ([each, value]) => [`--color-${each}`, colorValue(value, color)] as const,
    ),
    ['--shadow-popover', shadow.popover],
    ['--shadow-dialog', shadow.dialog],
    ['--border-width-default', `${String(borderWidth)}px`],
  ];
}

const quoted = (family: string): string => (/^[a-z-]+$/.test(family) ? family : `'${family}'`);

/** The family of a stand-in, as font-stand-ins.css defines it. */
export const fallbackFamily = (family: string, fallback: string): string =>
  `${family} Fallback ${fallback}`;

const rem = (pixels: number): string => `${String(pixels / 16)}rem`;

function textDeclarations(name: string, { size, line }: { size: number; line: number }) {
  return [
    [`--text-${name}`, rem(size)],
    [`--text-${name}--line-height`, `calc(${String(line)} / ${String(size)})`],
  ] as const;
}

/** Everything that no theme changes. */
function constantDeclarations(tokens: Tokens): Declarations {
  return [
    ...Object.entries(tokens.fonts).map(([role, { family, fallbacks, generic }]) => {
      const families = [
        family,
        ...fallbacks.map((fallback) => fallbackFamily(family, fallback.name)),
        ...generic,
      ];
      return [`--font-${role}`, families.map(quoted).join(', ')] as const;
    }),
    ...Object.entries(tokens.text).flatMap(([name, text]) => [
      ...textDeclarations(name, text),
      [`--text-${name}--font-weight`, String(text.weight)] as const,
    ]),
    ['--spacing', rem(tokens.spacing)],
    ...Object.entries(tokens.radius).map(
      ([name, value]) => [`--radius-${name}`, `${String(value)}px`] as const,
    ),
    ...Object.entries(tokens.duration).map(
      ([name, value]) => [`--duration-${name}`, `${String(value)}ms`] as const,
    ),
    ...Object.entries(tokens.ease).map(
      ([name, curve]) => [`--ease-${name}`, `cubic-bezier(${curve.join(', ')})`] as const,
    ),
    ...Object.entries(tokens.layer).map(
      ([name, value]) => [`--layer-${name}`, String(value)] as const,
    ),
  ];
}

/**
 * Without a choice of the user's, the system decides. `:where` counts for nothing, so all selectors
 * below weigh the same and the later rule wins; forced colours come last.
 */
const AUTOMATIC = ':root:where(:not([data-theme]))';
const chosen = (theme: string): string => `[data-theme='${theme}']`;
const DARK = '(prefers-color-scheme: dark)';
const MORE_CONTRAST = '(prefers-contrast: more)';

export function tokensCss(tokens: Tokens): string {
  const colors = (theme: ThemeName, selectors: readonly string[], media?: string): string =>
    rule(selectors, themeDeclarations(tokens, theme), media);
  const phone = Object.entries(tokens.text).flatMap(([name, text]) =>
    text.phone === undefined ? [] : textDeclarations(name, text.phone),
  );
  return [
    HEADER,
    rule([':root'], constantDeclarations(tokens)),
    rule([':root'], phone, `(width < ${String(tokens.breakpoints.tablet)}px)`),
    '/* Themes: `data-theme` holds the choice of the user, on <html> or on a part of the page. */',
    colors('light', [':root', chosen('light')]),
    colors('dark', [AUTOMATIC], DARK),
    colors('dark', [chosen('dark')]),
    colors('reading-room', [chosen('reading-room')]),
    colors('contrast-light', [chosen('high-contrast')]),
    colors('contrast-dark', [chosen('high-contrast')], DARK),
    '/* The system asks for more contrast: every choice follows but the reading room. */',
    colors('contrast-light', [AUTOMATIC, chosen('light')], MORE_CONTRAST),
    colors('contrast-dark', [AUTOMATIC], `${MORE_CONTRAST} and ${DARK}`),
    colors('contrast-dark', [chosen('dark')], MORE_CONTRAST),
    '/* The system has colours of its own (Windows contrast themes): nothing else counts. */',
    rule(
      [':root', '[data-theme]'],
      Object.entries(tokens.forcedColors).map(([name, value]) => [`--color-${name}`, value]),
      '(forced-colors: active)',
    ),
  ].join('\n\n');
}

/** Properties of tokens.css whose utilities Tailwind looks up under another name. */
const TAILWIND_NAMES: readonly (readonly [prefix: string, tailwind: string])[] = [
  ['--duration-', '--transition-duration-'],
  ['--layer-', '--z-index-'],
  ['--border-width-default', '--default-border-width'],
];

function tailwindName(property: string): string {
  const renamed = TAILWIND_NAMES.find(([prefix]) => property.startsWith(prefix));
  return renamed === undefined ? property : property.replace(...renamed);
}

/**
 * The theme for Tailwind. `inline` writes `var(--color-ink)` into a utility instead of a value, so
 * that it follows `data-theme`; `reference` keeps these lines, which name themselves, out of the
 * stylesheet. Tailwind's own theme is never imported, so its colours, type steps and radii have no
 * utility.
 */
export function themeCss(tokens: Tokens): string {
  const properties = [
    ...themeDeclarations(tokens, 'light').slice(1),
    ...constantDeclarations(tokens),
  ].map(([property]) => [tailwindName(property), `var(${property})`] as const);
  const constants: Declarations = [
    ...Object.entries(tokens.weight).map(
      ([name, value]) => [`--font-weight-${name}`, String(value)] as const,
    ),
    // A media query cannot read a property, so these are the numbers themselves.
    ...Object.entries(tokens.breakpoints).map(
      ([name, value]) => [`--breakpoint-${name}`, `${String(value)}px`] as const,
    ),
  ];
  return [HEADER, rule(['@theme inline reference'], [...properties, ...constants])].join('\n\n');
}
