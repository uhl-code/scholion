// What the preview videos and the trailer share: real play by the bot, a calm camera, one picture per call.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { browser, open, serve } from '../tests/e2e/lib.mjs';

/** Opens the game without starting its own clock's pictures; `begin` leaves the title. Every sound the game asks for lands in `window.__heard`. */
export async function start(w, h, begin = true) {
  const s = await serve(process.env.DIST ?? 'dist-qa'), b = await browser(), { page, errs } = await open(b, s.url, { ctx: { viewport: { width: w, height: h } }, save: JSON.stringify({ v: 2, stamp: 1, settings: { quality: process.env.Q ?? 'high', bob: 0.6 } }) });
  await page.evaluate(() => {
    const S = window.wd.g.stage, f = S.frame.bind(S), A = window.wd.g.audio, v = { y: null, p: 0 }; window.__draw = false; window.__view = v; window.__heard = []; window.__at = -1;
    // A calmer camera than the bot's own.
    S.frame = (s, a, dt) => { const p = s.player, y = p.yaw, q = p.pitch; if (v.y === null) { v.y = y; v.p = q; } let d = y - v.y; d = Math.atan2(Math.sin(d), Math.cos(d)); const k = 1 - Math.exp(-7 * dt); v.y += d * k; v.p += (q - v.p) * k; p.yaw = v.y; p.pitch = v.p; f(s, a, dt, window.__draw); p.yaw = y; p.pitch = q; };
    const log = (kind, name, o, n) => { if (window.__at < 0) return; const p = window.wd.g.sim.player; window.__heard.push({ at: window.__at, kind, name, n, ...o, ear: [p.p.x, p.p.y + 1.6, p.p.z, v.y ?? p.yaw] }); };
    A.play = (name, o = {}) => log('play', name, o, null); A.note = (name, n, o = {}) => log('play', name, o, n); A.loop = (key, name, gain, rate = 1, x, y, z) => log('loop', name || key, { key, gain, rate, x, y, z }, null);
    window.wd.bot('average', 5);
  });
  if (begin) await page.click('[data-a=start]'); return { page, errs, done: async () => { await b.close(); s.close(); } };
}
export const bare = (page) => page.evaluate(() => { document.querySelectorAll('#hud,.screen,#title,#touch,#black').forEach((q) => { q.style.display = 'none'; }); });
export const enter = async (page, c, seed) => { await page.evaluate(async ([c, seed]) => { const W = window.wd; await W.goto(c.k, { slots: c.slots, seed, up: { longwick: 1 } }); W.bot('average', seed); W.god(true); window.__view.y = null; W.g.state = 'play'; }, [c, seed]); await bare(page); };
/** Finds the best `sec` seconds of a shot over several seeds: enemies in view, kills, the boss. */
export async function plan(page, c) {
  let best = null;
  for (const seed of c.seeds ?? [3, 8, 14, 21]) {
    await enter(page, c, seed);
    const r = await page.evaluate((c) => { const W = window.wd, g = W.g, v = []; let kills = 0; for (let i = 0; i < c.to * 60; i++) { g.state === 'play' && g.advance(1 / 60); if (g.state !== 'play') break; const s = g.sim, p = s.player, y = window.__view.y, fx = -Math.sin(y), fz = -Math.cos(y); let q = 0, boss = 0; for (const f of s.foes) { if (!f.alive) continue; const dx = f.x - p.p.x, dz = f.z - p.p.z, l = Math.hypot(dx, dz) || 1, dot = (dx * fx + dz * fz) / l; if (f.def.threat === 0 || f.def.heavy >= 99) { if (dot > 0.86) boss = 1; continue; } if (dot > 0.84 && l > 2.5 && l < 17 && f.st !== 0) q += l < 11 ? 1 : 0.6; } const k = s.tally.kills - kills; kills = s.tally.kills; v.push(Math.min(q, 5) + k * 55 + (c.boss ? boss * 5 : 0) - (Math.abs(window.__view.p) > 0.5 ? 3 : 0) - (p.airborne ? 0.4 : 0)); } const N = Math.round(c.sec * 60); let sum = 0, top = -1, at = 0; for (let i = 0; i < v.length; i++) { sum += v[i]; if (i >= N) sum -= v[i - N]; if (i >= N + c.from * 60 && sum > top) { top = sum; at = i - N + 1; } } return { top, at }; }, c);
    if (!best || r.top > best.top) best = { ...r, seed };
  } return best;
}
/** Draws N pictures into the folder `out`. `cam` moves a free camera from one place to another instead of the player's view. */
export async function shoot(page, out, N, { cam = null, step = 1, from = 0, hands = !cam } = {}) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  for (let i = 0; i < N; i++) {
    const draw = i % step === 0, u = await page.evaluate(([i, N, draw, cam, hands]) => {
      const g = window.wd.g, S = g.stage, was = window.__was ?? 'play'; window.__at = i; window.__draw = draw && !cam; g.state = was; g.advance(1 / 60); g.state = 'load';
      if (cam) { const t = i / N, k = t * t * (3 - 2 * t) * 0.5 + t * 0.5, q = cam[0].map((a, j) => a + (cam[1][j] - a) * k), show = S.showVm; S.glimpse = { x: q[0], y: q[1], z: q[2], dx: q[3], dy: q[4], dz: q[5], fov: q[6] }; S.showVm = hands; window.__draw = draw; S.frame(g.sim, 1, 0); S.showVm = show; S.glimpse = null; }
      return draw ? S.gfx.canvas.toDataURL('image/jpeg', 0.95) : '';
    }, [i, N, draw, cam, hands]);
    if (draw && i >= from) writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'));
  } return page.evaluate(() => { const h = window.__heard; window.__heard = []; window.__at = -1; return h; });
}
/** Draws a part of the opening scene, from one second of it to another, in N pictures. */
export async function tale(page, out, N, [from, to], step = 1) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  await page.evaluate((from) => { const g = window.wd.g, S = g.stage; g.pilot = null; g.lead = true; g.told = 0; S.day = 1; S.rise = { up: 0, drink: 0 }; g.screens.story(); g.state = 'story'; window.__draw = false; for (let t = 0; t < from; t += 1 / 60) g.advance(1 / 60); g.told = from; g.state = 'load'; window.__heard = []; }, from); await bare(page);
  for (let i = 0; i < N; i++) {
    const draw = i % step === 0, u = await page.evaluate(([i, d, draw]) => { const g = window.wd.g; window.__at = i; window.__draw = draw; g.state = 'story'; g.advance(d); if (g.state === 'story') g.state = 'load'; return draw ? g.stage.gfx.canvas.toDataURL('image/jpeg', 0.95) : ''; }, [i, (to - from) / N, draw]);
    if (draw) writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'));
  } return page.evaluate(() => { const h = window.__heard; window.__heard = []; window.__at = -1; return h; });
}
export const skipTo = (page, n) => page.evaluate((n) => { const g = window.wd.g; for (let i = 0; i < n; i++) g.advance(1 / 60); g.state = 'load'; }, n);
