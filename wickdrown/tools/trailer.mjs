// The 30-second trailer: 1920 x 1080, 60 pictures per second, cut to the beat of the game's own music, with the sounds the game really asks for.
//   node tools/trailer.mjs plan <n> | shoot <n> | cards | join        single steps, so that several can run side by side
//   node tools/trailer.mjs all                                        everything, one after the other
// It is no submission video: CrazyGames wants those silent and 15 to 20 seconds long (tools/video.mjs).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { bare, enter, plan, shoot, skipTo, start, tale } from './film.mjs';
const DIR = 'test-output/trailer', W = 1920, H = 1080, BEAT = (60 * 60) / 84; mkdirSync(DIR, { recursive: true });
/** One row per cut; `b`: length in beats (84 a minute, 42 make 30 seconds). `cam` is a free camera from one place to another, `tale` a part of the opening scene in seconds. */
const CUTS = [
  { b: 6, k: 0, tale: [3.7, 9.5] },
  { b: 6, k: 0, hands: true, cam: [[0, 1.85, 32, -0.12, 0.03, -0.99, 74], [-0.2, 1.8, 26.5, -0.26, 0.1, -0.96, 74]] },
  { b: 2, k: 0, slots: ['snapwick', 'scattercoal'], from: 22, to: 60 },
  { b: 2, k: 3, slots: ['tinderfork', 'snapwick'], from: 10, to: 60 },
  { b: 2, k: 4, slots: ['longmatch', 'scattercoal'], boss: true, from: 5, to: 60 },
  { b: 2, k: 6, slots: ['scattercoal', 'snapwick'], from: 12, to: 70 },
  { b: 2, k: 8, slots: ['flarepot', 'snapwick'], from: 15, to: 70 },
  { b: 2, k: 9, slots: ['burningglass', 'scattercoal'], boss: true, from: 6, to: 70 },
  { b: 2, k: 11, slots: ['scattercoal', 'tinderfork'], from: 12, to: 70 },
  { b: 2, k: 13, slots: ['flarepot', 'scattercoal'], from: 15, to: 80 },
  { b: 2, k: 14, slots: ['tinderfork', 'longmatch'], boss: true, from: 6, to: 80 },
  { b: 2, k: 16, slots: ['snapwick', 'scattercoal'], from: 10, to: 70 },
  { b: 2, k: 17, slots: ['longmatch', 'scattercoal'], from: 10, to: 70 },
  { b: 3, k: 19, slots: ['burningglass', 'flarepot'], boss: true, from: 6, to: 110 },
  { b: 5, k: 15, cam: [[-1, 2.2, 21, 0.2, 0.2, -0.95, 56], [0.6, 2, 17.5, 0.2, 0.22, -0.95, 52]] },
];
let q = 0; for (const c of CUTS) { c.at = Math.round(q * BEAT); q += c.b; c.n = Math.round(q * BEAT) - c.at; c.sec = c.n / 60; } const TOTAL = Math.round(q * BEAT);
/** Words: first beat, last beat, height on the picture (0 to 1). */
const WORDS = [
  { text: 'A colossus drank the sun.', from: 1, to: 5.6, y: 0.8 }, { text: 'You carry the last lantern.', from: 6.8, to: 11.5, y: 0.86, small: true },
  { text: 'Every shot costs light.', from: 12.3, to: 15.8, y: 0.86, small: true }, { text: 'Burn bright \u2013 or strike from the dark.', from: 18.2, to: 21.8, y: 0.86, small: true, x: 0.515 }, { text: 'Four drowned realms. Four bosses.', from: 26.2, to: 29.8, y: 0.86, small: true, x: 0.515 },
  { logo: true, from: 37.5, to: 42, y: 0.42 }, { text: 'Keep the light alive.', from: 38.8, to: 42, y: 0.66, small: true },
];
const [cmd, a] = process.argv.slice(2), dir = (i) => `${DIR}/${String(i).padStart(2, '0')}`;
if (cmd === 'plan') { const c = CUTS[+a]; if (!c.cam && !c.tale) { const { page, done } = await start(320, 180), best = await plan(page, { ...c, seeds: [5, 9, 16, 23, 31] }); writeFileSync(`${dir(a)}.plan.json`, JSON.stringify(best)); console.log(a, best); await done(); } }
if (cmd === 'shoot') {
  const c = CUTS[+a], t = Date.now(), { page, done, errs } = await start(W, H), step = Number(process.env.STEP ?? 1); let heard;
  if (c.tale) { await enter(page, { ...c, slots: ['snapwick'] }, 5); heard = await tale(page, dir(a), c.n, c.tale, step); }
  else if (c.cam) { await enter(page, { ...c, slots: ['snapwick'] }, 5); await page.evaluate(() => { const W = window.wd; W.idle(); W.skip(1.5); W.g.state = 'load'; }); await bare(page); await shoot(page, dir(a), c.n, { cam: c.cam, hands: !!c.hands, step }); heard = []; }
  else { const p = JSON.parse(readFileSync(`${dir(a)}.plan.json`, 'utf8')); await enter(page, c, p.seed); await skipTo(page, p.at); heard = await shoot(page, dir(a), c.n, { step }); }
  writeFileSync(`${dir(a)}.heard.json`, JSON.stringify(heard)); console.log(a, `${c.n} pictures in ${((Date.now() - t) / 1000).toFixed(0)} s, ${heard.length} sounds`, errs.length ? errs : 'ok'); await done();
}
if (cmd === 'cards') {
  const { page, done } = await start(W, H, false);
  for (const [i, w] of WORDS.entries()) { await page.evaluate(([w]) => { document.documentElement.style.background = document.body.style.background = 'transparent'; for (const e of [...document.body.children]) if (e.tagName !== 'SCRIPT') e.style.display = 'none'; document.querySelector('#card')?.remove(); const d = document.createElement('div'); d.id = 'card'; d.style.cssText = `position:fixed;inset:0;display:grid;place-items:center;z-index:99;transform:translate(${((w.x ?? 0.5) - 0.5) * 100}%,${(w.y - 0.5) * 100}%)`; d.innerHTML = w.logo ? '<h1 class="logo" style="font-size:240px;margin:0">Wickdrown</h1>' : `<p style="margin:0;font:600 ${w.small ? 68 : 100}px/1.1 'Grenze Gotisch',serif;color:#ffe6bf;text-shadow:0 0 6px #120a06,0 3px 10px #120a06,0 0 40px #120a06cc,0 0 60px #ff8a2c55">${w.text}</p>`; document.body.append(d); }, [w]); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300); await page.screenshot({ path: `${DIR}/word${i}.png`, omitBackground: true }); }
  await done();
}
if (cmd === 'join') {
  const files = []; let last = ''; for (const [i, c] of CUTS.entries()) { const have = new Set(readdirSync(dir(i))); for (let f = 0; f < c.n; f++) { const n = `${String(f).padStart(4, '0')}.jpg`; if (have.has(n)) last = `${process.cwd()}/${dir(i)}/${n}`; files.push(last); } } if (files.length !== TOTAL) throw new Error(`${files.length} pictures instead of ${TOTAL}`);
  writeFileSync(`${DIR}/list.txt`, files.map((f) => `file '${f}'\nduration 0.016666667`).join('\n'));
  writeFileSync(`${DIR}/score.json`, JSON.stringify({ total: TOTAL, beat: BEAT, cuts: CUTS.map((c, i) => ({ at: c.at, n: c.n, k: c.k, heard: existsSync(`${dir(i)}.heard.json`) ? JSON.parse(readFileSync(`${dir(i)}.heard.json`, 'utf8')) : [] })) }));
  execFileSync('node', ['tools/run.mjs', 'tools/trailer-sound.ts', DIR], { stdio: 'inherit' }); mkdirSync('submission/trailer', { recursive: true }); const target = 'submission/trailer/wickdrown-trailer-30s.mp4';
  const s = (b) => ((b * BEAT) / 60).toFixed(3), first = WORDS.map((w, i) => ['-loop', '1', '-framerate', '60', '-t', String(TOTAL / 60), '-i', `${DIR}/word${i}.png`]).flat(); let g = `[0:v]setpts=N/60/TB,fps=60,format=yuv420p,fade=t=in:st=0:d=0.9,eq=brightness='if(gte(t,${s(37)}),-0.1*min(1,(t-${s(37)})/0.5),0)':eval=frame,fade=t=in:st=${s(37)}:d=0.4:color=0xffe9c8:enable='gte(t,${s(37)})'[v0]`;
  WORDS.forEach((w, i) => { const end = w.to >= q; g += `;[${i + 1}:v]format=rgba,fade=t=in:st=${s(w.from)}:d=0.45:alpha=1${end ? '' : `,fade=t=out:st=${(s(w.to) - 0.35).toFixed(3)}:d=0.35:alpha=1`}[w${i}];[v${i}][w${i}]overlay=0:0:enable='between(t,${s(w.from)},${s(w.to)})'[v${i + 1}]`; });
  g += `;[v${WORDS.length}]fade=t=out:st=${(TOTAL / 60 - 0.6).toFixed(3)}:d=0.6[v]`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${DIR}/list.txt`, ...first, '-i', `${DIR}/sound.wav`, '-filter_complex', g, '-map', '[v]', '-map', `${WORDS.length + 1}:a`, '-frames:v', String(TOTAL), '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '12500k', '-bufsize', '19M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(TOTAL / 60), '-movflags', '+faststart', target], { stdio: 'inherit' }); console.log(target);
}
if (cmd === 'all') { const run = (...x) => execFileSync('node', ['tools/trailer.mjs', ...x], { stdio: 'inherit' }); for (let i = 0; i < CUTS.length; i++) { run('plan', String(i)); run('shoot', String(i)); } run('cards'); run('join'); }
process.exit(0);
