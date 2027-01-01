// The pages of the slow visits (M00-07b): the first page of the web app, built anew for the lab, with
// a script of the lab in place of its own (src/slow-visit/arrival.ts). WebKit paints nothing as long as the
// page knows a font file that has not loaded, needed or not, so the second version leaves them out.
// `@scholion/web` is a dev dependency only so that Turborepo builds the lab again when the app changes.
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';

const WEB = fileURLToPath(new URL('../../../apps/web', import.meta.url));
const HOME = '/slow-visit/assets/';
/** Those with files; the stand-ins are fonts that the device has. */
const FONT_FILES = /@font-face\s*\{[^}]*url\([^}]*\}/g;

/** Replaces what has to be there, or the pages would show something else than the app. */
function replaced(text: string, pattern: RegExp, by: string): string {
  if (text.search(pattern) < 0) throw new Error(`the app's first page has no ${String(pattern)}`);
  return text.replace(pattern, by);
}

export const slowVisit = (): Plugin => ({
  name: 'scholion-lab:slow-visit',
  apply: 'build',
  async generateBundle() {
    const result = await build({ root: WEB, logLevel: 'error', build: { write: false } });
    if (!('output' in result)) throw new Error('expected one build of the web app');
    const emit = (fileName: string, source: string | Uint8Array): void => {
      this.emitFile({ type: 'asset', fileName: `slow-visit/${fileName}`, source });
    };
    for (const file of result.output) {
      if (file.type !== 'asset') continue;
      const name = file.fileName.replace(/^assets\//, '');
      if (name.endsWith('.woff2')) emit(`assets/${name}`, file.source);
      // The licences of the fonts.
      if (name === 'third-party-notices.txt') emit(name, file.source);
      if (name.endsWith('.css')) {
        const css = String(file.source).replaceAll('/assets/', HOME);
        emit(`assets/${name}`, css);
        emit(`assets/fonts-later-${name}`, replaced(css, FONT_FILES, ''));
      }
      if (name === 'index.html') {
        const page = replaced(
          replaced(String(file.source), /\/assets\/index-[^"]*\.js/, '/slow-visit/arrival.js'),
          /<link rel="(?:modulepreload|manifest|icon|apple-touch-icon)"[^>]*>\s*/g,
          '',
        );
        emit('app/index.html', replaced(page, /\/assets\//g, HOME));
        emit('fonts-later/index.html', replaced(page, /\/assets\//g, `${HOME}fonts-later-`));
      }
    }
  },
});
