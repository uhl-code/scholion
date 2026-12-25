// Takes screenshots of the workbench: node tools/shot.mjs <script.js> — the script gets (page, shot).
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'); mkdirSync('test-output', { recursive: true });
const up = async () => { try { return (await fetch('http://localhost:5199/lab.html')).ok; } catch { return false; } };
let srv; if (!(await up())) { srv = spawn('npx', ['vite', '--port', '5199', '--strictPort'], { stdio: 'ignore', detached: true }); srv.unref(); for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 300)); }
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('ReadPixels'))) console.log('[' + m.type() + ']', m.text().slice(0, 1200)); }); page.on('pageerror', (e) => console.log('[pageerror]', e.message, (e.stack ?? '').slice(0, 400)));
await page.goto('http://localhost:5199/lab.html'); await page.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 });
const shot = async (n) => { await page.screenshot({ path: `test-output/${n}.jpg`, quality: 88, type: 'jpeg' }); };
try { await (await import(pathToFileURL(resolve(process.argv[2])).href)).default(page, shot, process.argv.slice(3)); } finally { await b.close(); }
process.exit(0);
