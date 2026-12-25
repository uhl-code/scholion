// Key art for the store page, rendered from the game's own scene: node tools/covers.mjs [name …]
import { mkdirSync } from 'node:fs';
import { browser, open, serve } from '../tests/e2e/lib.mjs';
/** Camera, size of the colossus, enemies [type, x, z, height, turn], light of the lantern and place of the title for each format. */
export const COVERS = {
  '1920x1080': { w: 1920, h: 1080, cam: [0.9, 1.0, 38.5], look: [-0.41, 0.3, -1], fov: 52, giant: 1.12, foes: [['husk', -1.25, 33.4, 0.5], ['husk', 0.85, 34.3, 0.1], ['husk', 0.2, 28.6, 0.2]], title: { left: '50%', top: '80%', size: 300 } },
  '800x1200': { w: 800, h: 1200, cam: [0.9, 1.0, 38.5], look: [-0.41, 0.25, -1], fov: 66, giant: 1.12, foes: [['husk', -1.15, 34.4, 0.5], ['husk', 0.55, 34.9, 0.1], ['husk', 0.0, 29.6, 0.2]], title: { left: '50%', top: '85%', size: 178 } },
  '800x800': { w: 800, h: 800, cam: [0.9, 1.0, 38.5], look: [-0.41, 0.31, -1], fov: 52, giant: 1.12, foes: [['husk', -1.3, 33.4, 0.5], ['husk', 0.4, 34.0, 0.1]], title: { left: '50%', top: '83%', size: 178 } },
};
export async function stageCover(page, c) {
  await page.evaluate(async (c) => {
    const W = window.wd, g = W.g; await W.goto(0); g.state = 'hold'; const S = g.stage, s = g.sim, p = s.player, L = S.level; L.look = { ...L.look, giant: L.look.giant * c.giant, ash: 1 }; L.setLook(S.sky, S.gfx.grade); S.gfx.grade.uVig.value = 0.3; S.gfx.grade.uBloom.value = 0.95; S.gfx.grade.uSat.value = 1.3; S.gfx.grade.uExp.value *= 1.12;
    for (const [t, x, z, turn] of c.foes) { const e = s.spawn(t, x, 0.12, z); e.st = 1; e.y = e.py = 0.12; e.yaw = turn; e.t = 2; e.px = x; e.pz = z; }
    p.light = 92; S.shown = 92; p.p.set(c.cam[0], c.cam[1] - 1.6, c.cam[2]); p.prev.copy(p.p); p.yaw = Math.atan2(-c.look[0], -c.look[2]); const l = Math.hypot(...c.look); S.glimpse = { x: c.cam[0], y: c.cam[1], z: c.cam[2], dx: c.look[0] / l, dy: c.look[1] / l, dz: c.look[2] / l, fov: c.fov }; S.showVm = false;
    document.querySelectorAll('#hud,.screen,#title,#touch').forEach((q) => { q.style.display = 'none'; });
    for (let i = 0; i < 50; i++) S.frame(s, 1, 1 / 30, i > 48);
  }, c);
}
export async function title(page, c, opacity = 1) {
  await page.evaluate(([t, o]) => { document.getElementById('kt')?.remove(); if (!t) return; const e = document.createElement('div'); e.id = 'kt'; e.innerHTML = '<div class="shade"></div><h1>Wickdrown</h1>'; e.style.cssText = `position:fixed;inset:0;z-index:99;opacity:${o}`; const h = e.lastElementChild; h.style.cssText = `position:absolute;left:${t.left};top:${t.top};transform:translate(-50%,-50%);margin:0;font:600 ${t.size}px/1 'Grenze Gotisch',serif;letter-spacing:-.01em;white-space:nowrap;padding:.1em .12em .2em;background:linear-gradient(180deg,#fff6e0 12%,#ffc877 55%,#d8702e 94%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 .03em .015em #140a05) drop-shadow(0 .02em .1em #000c) drop-shadow(0 0 .2em #ff8a2c88)`; e.firstElementChild.style.cssText = `position:absolute;inset:0;background:linear-gradient(0deg,#080504e8 0,#08050499 24%,#08050400 50%)`; document.body.append(e); }, [c.title, opacity]);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync('submission/covers', { recursive: true }); const only = process.argv.slice(2), s = await serve('dist-qa'), b = await browser();
  await Promise.all(Object.entries(COVERS).filter(([n]) => !only.length || only.includes(n)).map(async ([n, c]) => { const { page, errs } = await open(b, s.url, { ctx: { viewport: { width: c.w, height: c.h } }, save: JSON.stringify({ v: 2, stamp: 1, settings: { quality: 'high' } }) }); await page.evaluate(() => { const S = window.wd.g.stage, f = S.frame.bind(S); S.frame = (...a) => f(...a); window.wd.idle(); }); await page.click('[data-a=start]'); await stageCover(page, c); await title(page, c); await page.evaluate(() => { const g = window.wd.g; g.state = 'load'; g.stage.frame(g.sim, 1, 0, true); }); await page.screenshot({ path: `submission/covers/${n}.png`, type: 'png' }); console.log(n, errs.length ? errs : 'ok'); await page.close(); }));
  await b.close(); s.close(); process.exit(0);
}
