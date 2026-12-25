// Runs a TypeScript tool in Node through Vite's module runner: node tools/run.mjs tools/x.ts [args]
import { createServer } from 'vite';
const [file, ...args] = process.argv.slice(2);
process.argv = [process.argv[0], file, ...args];
const server = await createServer({
  configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
  define: { __QA__: 'true' }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try { await server.ssrLoadModule('/' + file); await globalThis.__toolDone; } catch (e) { console.error(e); process.exitCode = 1; }
await server.close();
process.exit(process.exitCode ?? 0);
