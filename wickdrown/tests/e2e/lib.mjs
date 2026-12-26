// Shared helpers of the browser checks. They drive the build in dist-qa (production code plus the debug interface) or the real one in dist.
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'; import { extname, join, normalize } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml' };
export const OUT = 'test-output'; mkdirSync(OUT, { recursive: true });
/** Static file server under a sub path, as on the platform: absolute paths in the build would fail here. */
export function serve(dir) {
  const log = []; const s = createServer((q, r) => { const u = decodeURIComponent((q.url ?? '/').split('?')[0]); if (!u.startsWith('/some/folder/')) { r.writeHead(404); r.end(); log.push([404, u, 0]); return; } let f = join(dir, normalize(u.slice(12))); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); if (!existsSync(f)) { r.writeHead(404); r.end(); log.push([404, u, 0]); return; } const b = readFileSync(f); log.push([200, u, b.length]); r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/some/folder/`, log, close: () => s.close() })));
}
export const browser = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const quiet = (s) => s.includes('ReadPixels') || s.includes('sdk.crazygames') || s.includes('ERR_FAILED') || s.includes('GPU stall');
/** Opens the game in a fresh profile. `sdk` is a script that stands in for the platform's one; without it the request fails. */
export async function open(b, url, o = {}) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US', ...(o.ctx ?? {}) }); await ctx.route('https://sdk.crazygames.com/**', (r) => (o.sdk ? r.fulfill({ contentType: 'text/javascript', body: o.sdk }) : r.abort())); const errs = [], outside = []; const page = await ctx.newPage();
  page.on('request', (q) => { const u = q.url(); if (!u.startsWith(url) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); }); page.on('console', (m) => { const s = m.text(); if (o.anyConsole ? !quiet(s) : (m.type() === 'error' || m.type() === 'warning') && !quiet(s)) errs.push(`[${m.type()}] ${s.slice(0, 400)}`); }); page.on('pageerror', (e) => errs.push(`[pageerror] ${e.message} ${(e.stack ?? '').slice(0, 300)}`));
  if (o.init) await page.addInitScript(o.init); if (o.save) await page.addInitScript((s) => { if (!localStorage.getItem('wickdrown')) localStorage.setItem('wickdrown', s); }, o.save); await page.goto(url + (o.query ?? '')); if (!o.raw) await page.waitForFunction(() => window.wd && window.wd.state === 'title', null, { timeout: 90000 }); return { ctx, page, errs, outside };
}
/** From the title into play: the first time the opening scene comes in between, and any key or a tap ends it. */
export async function begin(page, tap = false) {
  await (tap ? page.tap('[data-a=start]') : page.click('[data-a=start]')); await page.waitForFunction(() => ['story', 'play', 'reward', 'wake'].includes(window.wd.state), null, { timeout: 60000 }); if ((await page.evaluate(() => window.wd.state)) !== 'story') return;
  await page.waitForFunction(() => window.wd.state !== 'story' || window.wd.g.told > 0.8, null, { timeout: 60000 }); if ((await page.evaluate(() => window.wd.state)) === 'story') await (tap ? page.touchscreen.tap(60, 60) : page.keyboard.press('KeyX')); await page.waitForFunction(() => window.wd.state !== 'story');
}
export const SIZES = [[800, 450], [821, 462], [907, 510], [1077, 606], [1216, 684], [1280, 720], [1366, 768], [1536, 864], [1920, 1080], [1080, 607]];
/** Collects results of one check file and ends the process with them. */
export class Report {
  constructor(name) { this.name = name; this.bad = 0; this.n = 0; }
  ok(c, text) { this.n++; if (!c) this.bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${this.name}: ${text}`); return !!c; }
  end() { console.log(`${this.bad ? 'FAILED' : 'PASSED'} ${this.name}: ${this.n - this.bad}/${this.n}`); process.exit(this.bad ? 1 : 0); }
}
