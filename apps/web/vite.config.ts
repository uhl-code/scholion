import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { appName } from './config/app-name.ts';

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  plugins: [appName()],
  build: {
    // dist/.vite/manifest.json tells `pnpm budgets:check` which chunks load with the first page.
    manifest: true,
  },
  server: {
    fs: {
      // `pnpm dev --host` opens the dev server to the local network. Serve only what the app can
      // import, not the whole repository (personal Claude Code files, local notes).
      allow: [fromHere('.'), fromHere('../../packages'), fromHere('../../node_modules')],
    },
  },
});
