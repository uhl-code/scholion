// The answers for addresses without a file (docs/tech/platforms-release.md#web-app-pwa): `404.html` is
// the app's page, which then says by itself that it does not know the address. Below `/assets/`, where
// everything is cached for a year, a copy of the page would outlive its version, so the answer is empty.
import type { Plugin } from 'vite';

export function notFoundPages(): Plugin {
  return {
    name: 'scholion:not-found-pages',
    apply: 'build',
    // After Vite has written the page.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') this.error('the build has no index.html to copy to 404.html');
      this.emitFile({ type: 'asset', fileName: '404.html', source: page.source });
      this.emitFile({ type: 'asset', fileName: 'assets/404.html', source: '' });
    },
  };
}
