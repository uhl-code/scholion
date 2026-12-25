import { defineConfig } from 'vite';

// `--mode qa` keeps the debug API that the bot and the browser checks use; the production build drops it.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __QA__: JSON.stringify(mode === 'qa' || mode === 'development' || mode === 'test') },
  build: {
    target: 'es2022',
    outDir: mode === 'qa' ? 'dist-qa' : 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    modulePreload: { polyfill: false },
    // Nothing is written to the console of the player, not even by the libraries.
    rolldownOptions: mode === 'production' ? { output: { minify: { compress: { dropConsole: true, dropDebugger: true }, mangle: true, codegen: true } } } : {},
  },
  worker: { format: 'es' as const },
}));
