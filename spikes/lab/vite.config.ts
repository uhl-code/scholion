import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { labHeaders } from './config/headers.ts';

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

// `vite preview` serves the headers of the deployed lab (public/_headers), so that its policy can
// be tried on the laptop. The dev server takes only the two that make the page cross-origin
// isolated, which gives performance.now() a resolution of microseconds instead of 0.1 or 1 ms;
// the rest would block Vite's own development helpers.
const deployed = labHeaders();
// Over plain HTTP on loopback, upgrade-insecure-requests would have WebKit ask for https://.
const previewed = {
  ...deployed,
  'Content-Security-Policy': (deployed['Content-Security-Policy'] ?? '')
    .split(';')
    .map((directive) => directive.trim())
    .filter((directive) => directive !== '' && directive !== 'upgrade-insecure-requests')
    .join('; '),
};
const isolation = Object.fromEntries(
  Object.entries(deployed).filter(([name]) =>
    ['cross-origin-opener-policy', 'cross-origin-embedder-policy'].includes(name.toLowerCase()),
  ),
);

export default defineConfig({
  define: {
    // Which commit measured: a pasted result names the code that produced it.
    __LAB_BUILD__: JSON.stringify(process.env['GITHUB_SHA']?.slice(0, 7) ?? 'local'),
  },
  build: {
    rolldownOptions: {
      // One page per spike, so that each loads only its own code.
      input: {
        index: fromHere('index.html'),
        'aes-gcm': fromHere('aes-gcm/index.html'),
        'crdt-load': fromHere('crdt-load/index.html'),
        outliner: fromHere('outliner/index.html'),
        prose: fromHere('prose/index.html'),
        segmentation: fromHere('segmentation/index.html'),
      },
    },
  },
  resolve: {
    // Loro only through its web build (spikes/crdt/src/loro.ts), also where loro-prosemirror
    // imports the bare package, so that the editor and its binding share one Loro (M00-11).
    alias: [{ find: /^loro-crdt$/, replacement: 'loro-crdt/web' }],
  },
  server: {
    // Next to the web app's 5173, so that both can run at once.
    port: 5174,
    strictPort: true,
    headers: isolation,
    fs: {
      // Serve only the lab and the modules it imports, not the whole repository.
      allow: [fromHere('.'), fromHere('../../node_modules')],
    },
  },
  preview: { headers: previewed },
});
