import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { appName } from './config/app-name.ts';
import { ariaLanguages } from './config/aria-languages.ts';
import { deploymentHeaders } from './config/headers.ts';
import { installable } from './config/installable.ts';
import { messages } from './config/messages.ts';
import { notFoundPages } from './config/not-found-pages.ts';
import { notices } from './config/notices.ts';
import { serviceWorker } from './config/service-worker.ts';
import { hasTestAids } from './config/test-aids.ts';

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  // deploymentHeaders: `vite preview`, which the end-to-end tests use, serves what Cloudflare serves.
  plugins: [
    appName(),
    installable(),
    messages(),
    ariaLanguages(),
    tailwindcss(),
    react(),
    deploymentHeaders(),
    notices(),
    notFoundPages(),
    serviceWorker(),
  ],
  define: {
    // The pseudo-locales and the pages below /dev/ help whoever checks a screen, on the beta and in
    // previews too. A build for the public leaves them out with SCHOLION_TEST_AIDS=off
    // (docs/tech/platforms-release.md#test-aids).
    __TEST_AIDS__: JSON.stringify(hasTestAids(process.env['SCHOLION_TEST_AIDS'])),
  },
  build: {
    // dist/.vite/manifest.json tells `pnpm budgets:check` which chunks load with the first page.
    manifest: true,
    // Every font and image stays a file: the policy of the deployed app allows no fonts in `data:`.
    assetsInlineLimit: 0,
    modulePreload: {
      // Vite asks ahead for the parts of a script that is loaded later. For one that comes at a
      // press, WebKit then warns now and then: three seconds after the page has loaded it looks
      // whether everything asked for ahead was used, and may meet a part that is just arriving.
      // The pseudo-locales come at a press, in two small parts because the gallery shares them.
      resolveDependencies: (file, parts) => (file.includes('/pseudo-') ? [] : parts),
    },
  },
  server: {
    fs: {
      // `pnpm dev --host` opens the dev server to the local network. Serve only what the app can
      // import, not the whole repository (personal Claude Code files, local notes).
      allow: [fromHere('.'), fromHere('../../packages'), fromHere('../../node_modules')],
    },
  },
});
