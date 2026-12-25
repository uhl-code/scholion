// The graphics control: every step works without an error, is remembered, and resolution and frame cap do what they say.
import { browser, open, Report, serve } from './lib.mjs';
const R = new Report('power'), s = await serve('dist-qa'), b = await browser(), LEVELS = ['lowest', 'low', 'medium', 'high', 'ultra'];
const { page, errs } = await open(b, s.url, { ctx: { viewport: { width: 480, height: 270 } }, save: JSON.stringify({ v: 2, stamp: 1, tier: 'medium', settings: { lang: 'en' } }) });
const show = () => page.evaluate(() => { window.wd.g.screens.settings('title'); document.querySelector('[data-a=tab][data-v=view]').click(); });
const now = () => page.evaluate(() => { const g = window.wd.g; return { p: g.power(), q: g.store.data.settings.quality, bars: document.querySelectorAll('.bars .on, .bars [class~=on]').length, w: g.stage.gfx.r.domElement.width, rw: g.stage.gfx.rw, text: document.querySelector('.power')?.parentElement?.textContent ?? '' }; });
const press = (n) => page.evaluate((n) => { const l = [...document.querySelectorAll('.power button')]; (n < 0 ? l[0] : n > 0 ? l[l.length - 2] : l[l.length - 1]).click(); }, n);
await page.click('[data-a=start]'); await page.evaluate(() => { const S = window.wd.g.stage; window.__n = 0; const f = S.frame.bind(S); S.frame = (...a) => { window.__n++; if (window.__real) f(...a); }; }); await show();
R.ok((await now()).q === 'auto', 'starts on Automatic');
for (let i = 0; i < 4; i++) await press(-1); let a = await now(); R.ok(a.p === 'lowest' && a.q === 'lowest', `minus leads down to the lowest step (${a.p})`); const seen = [], sizes = [];
for (let i = 0; i < LEVELS.length; i++) { await page.evaluate(async () => { window.__real = true; await new Promise((r) => setTimeout(r, 60)); window.wd.g.advance(1 / 60); window.__real = false; }); a = await now(); seen.push(a.p); sizes.push(a.rw); await press(1); }
R.ok(seen.join() === LEVELS.join(), `plus goes through all five steps and draws a picture on each: ${seen.join(', ')}`); R.ok(sizes[0] < sizes[2], `the lowest step works with fewer pixels (${sizes.join(', ')})`);
await page.waitForTimeout(300); const saved = await page.evaluate(() => JSON.stringify(window.wd.g.store.data.settings)); R.ok(saved.includes('"quality":"ultra"'), 'the choice is in the save');
const set = (k, v) => page.evaluate(([k, v]) => { const r = document.querySelector(`input[data-k=${k}]`); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);
const before = (await now()).rw; await set('res', '0.5'); await page.waitForTimeout(200); const half = (await now()).rw; R.ok(Math.abs(half / before - 0.5) < 0.03, `resolution at 50 % halves the width of the picture (${before} → ${half})`); await set('res', '1');
const rate = async () => page.evaluate(async () => { const n = window.__n, t = performance.now(); await new Promise((r) => setTimeout(r, 1500)); return ((window.__n - n) * 1000) / (performance.now() - t); });
const free = await rate(); await page.evaluate(() => document.querySelector('[data-a=set][data-v="cap=30"]').click()); const capped = await rate(); R.ok(capped < 32 && capped > Math.min(free, 30) * 0.7, `30 pictures per second are kept (${free.toFixed(0)} → ${capped.toFixed(0)})`);
await page.evaluate(() => document.querySelector('[data-a=set][data-v^="fps="]').click()); await page.waitForTimeout(900); R.ok(/\d+ fps/.test(await page.evaluate(() => document.querySelector('#fps')?.textContent ?? '')), 'the counter shows pictures per second');
await press(0); a = await now(); R.ok(a.q === 'auto', 'Automatic can be chosen again'); R.ok(a.p !== 'ultra', `Automatic never keeps Ultra (${a.p})`); R.ok(!errs.length, `no console errors ${errs.slice(0, 2).join(' | ')}`);
const c = await open(b, s.url, { ctx: { viewport: { width: 480, height: 270 } }, save: JSON.stringify({ v: 2, stamp: 1, settings: { quality: 'medium', res: 0.5 } }) }); const rw = await c.page.evaluate(() => window.wd.g.stage.gfx.rw); R.ok(rw === 240, `a saved resolution is used from the start (${rw})`);
await b.close(); s.close(); R.end();
