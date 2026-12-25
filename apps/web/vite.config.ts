import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { appName } from './config/app-name.ts';
import { ariaLanguages } from './config/aria-languages.ts';
import { deploymentHeaders } from './config/headers.ts';
import { messages } from './config/messages.ts';
import { notFoundPages } from './config/not-found-pages.ts';
import { notices } from './config/notices.ts';

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  // deploymentHeaders: `vite preview`, which the end-to-end tests use, serves what Cloudflare serves.
  plugins: [
    appName(),
    messages(),
    ariaLanguages(),
    tailwindcss(),
    react(),
    deploymentHeaders(),
    notices(),
    notFoundPages(),
  ],
  define: {
    // The pseudo-locales help whoever checks a screen, on the beta and in previews too. A build for
    // the public leaves them out with SCHOLION_PSEUDO_LOCALES=off (docs/tech/i18n.md).
    __PSEUDO_LOCALES__: JSON.stringify(process.env['SCHOLION_PSEUDO_LOCALES'] !== 'off'),
  },
  build: {
    // dist/.vite/manifest.json tells `pnpm budgets:check` which chunks load with the first page.
    manifest: true,
    // Every font and image stays a file: the policy of the deployed app allows no fonts in `data:`.
    assetsInlineLimit: 0,
  },
  server: {
    fs: {
      // `pnpm dev --host` opens the dev server to the local network. Serve only what the app can
      // import, not the whole repository (personal Claude Code files, local notes).
      allow: [fromHere('.'), fromHere('../../packages'), fromHere('../../node_modules')],
    },
  },
});
