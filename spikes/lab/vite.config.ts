import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

// Cross-origin isolation gives performance.now() a resolution of microseconds; without it browsers
// round to 0.1 or 1 ms, as long as one run of a fast benchmark. The deployed lab sends the same
// two headers (M00-15e).
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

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
      },
    },
  },
  server: {
    // Next to the web app's 5173, so that both can run at once.
    port: 5174,
    strictPort: true,
    headers: ISOLATION,
    fs: {
      // Serve only the lab and the modules it imports, not the whole repository.
      allow: [fromHere('.'), fromHere('../../node_modules')],
    },
  },
  preview: { headers: ISOLATION },
});
