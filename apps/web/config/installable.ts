// What makes the app installable (docs/tech/platforms-release.md#web-app-pwa): the web app manifest,
// the icons and the colours of the browser's own bars. Everything is made here from `APP_NAME`, the
// design tokens and the app mark, so that none of it can differ from the app.
import { APP_NAME } from '@scholion/core';
import tokens from '@scholion/ui/tokens.json' with { type: 'json' };
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { favicon, icon, type IconColors, maskableIcon, monochromeIcon } from './icons.ts';

const {
  light,
  dark,
  'contrast-light': contrastLight,
  'contrast-dark': contrastDark,
} = tokens.themes;

/** An edge that shows on any home screen, which the pale one of the bar would not. */
const ICON_COLORS: IconColors = {
  ground: light.color.gesso,
  page: light.color.vellum,
  edge: light.color['line-strong'],
  line: light.color.lapis,
};

export const MANIFEST_FILE = 'manifest.webmanifest';

const manifestIcon = (name: string, size: number, purpose: string) => ({
  src: `/icons/${name}.png`,
  sizes: `${String(size)}x${String(size)}`,
  type: 'image/png',
  purpose,
});

/**
 * The manifest (W3C Web App Manifest). It names nothing that a person would read but the name of the
 * app, because no language of the visitor reaches a static file. The system shows the background
 * while the app starts, in one colour whatever the scheme.
 */
export const manifest = {
  id: '/',
  name: APP_NAME,
  short_name: APP_NAME,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: light.color.gesso,
  theme_color: light.color.gesso,
  // Opened again, from its icon or a link, the app comes to the front as it was left.
  launch_handler: { client_mode: 'focus-existing' },
  icons: [
    manifestIcon('icon-192', 192, 'any'),
    manifestIcon('icon-512', 512, 'any'),
    manifestIcon('maskable-192', 192, 'maskable'),
    manifestIcon('maskable-512', 512, 'maskable'),
    manifestIcon('monochrome-512', 512, 'monochrome'),
  ],
};

/** Every file of this part of the app, by its name in the build. */
export function installableFiles(): ReadonlyMap<string, string | Uint8Array> {
  return new Map<string, string | Uint8Array>([
    [MANIFEST_FILE, `${JSON.stringify(manifest, undefined, 2)}\n`],
    ['favicon.svg', favicon({ ...ICON_COLORS, edge: light.color.ink })],
    ['icons/icon-192.png', icon(192, ICON_COLORS)],
    ['icons/icon-512.png', icon(512, ICON_COLORS)],
    ['icons/maskable-192.png', maskableIcon(192, ICON_COLORS)],
    ['icons/maskable-512.png', maskableIcon(512, ICON_COLORS)],
    ['icons/monochrome-512.png', monochromeIcon(512)],
    // iPhone and iPad take this one and round its corners themselves.
    ['icons/apple-touch-icon.png', maskableIcon(180, ICON_COLORS)],
  ]);
}

/**
 * The colour of the browser's bars above the app: the ground of its own bar in each theme that the
 * system asks for (packages/ui/src/tokens.css). A browser takes the first one that matches.
 */
const THEME_COLORS: readonly (readonly [media: string, color: string])[] = [
  ['(prefers-contrast: more) and (prefers-color-scheme: dark)', contrastDark.color.gesso],
  ['(prefers-contrast: more)', contrastLight.color.gesso],
  ['(prefers-color-scheme: dark)', dark.color.gesso],
  ['(prefers-color-scheme: light)', light.color.gesso],
];

export const headTags: HtmlTagDescriptor[] = [
  ...THEME_COLORS.map(([media, content]) => ({
    tag: 'meta',
    attrs: { name: 'theme-color', media, content },
  })),
  { tag: 'link', attrs: { rel: 'manifest', href: `/${MANIFEST_FILE}` } },
  { tag: 'link', attrs: { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' } },
  { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' } },
].map((tag) => ({ ...tag, injectTo: 'head' }));

const TYPES: Readonly<Record<string, string>> = {
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
};

/** Writes the files into the build, serves them in development and names them in the page. */
export function installable(): Plugin {
  return {
    name: 'scholion:installable',
    transformIndexHtml: () => headTags,
    configureServer(server) {
      const files = installableFiles();
      server.middlewares.use((request, response, next) => {
        const name = request.url?.replace(/\?.*$/, '').slice(1) ?? '';
        const file = files.get(name);
        if (file === undefined) {
          next();
          return;
        }
        response.setHeader('content-type', TYPES[name.replace(/^.*\./, '')] ?? '');
        response.end(file);
      });
    },
    generateBundle() {
      for (const [fileName, source] of installableFiles()) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
