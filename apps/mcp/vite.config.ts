import { defineConfig } from 'vite';

// A Node bundle in dist/; workspace packages get bundled in once the server uses them (M08).
export default defineConfig({
  build: {
    ssr: 'src/index.ts',
    outDir: 'dist',
  },
});
