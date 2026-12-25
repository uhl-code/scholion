// Preview videos, drawn picture by picture at 60 fps from real play by the bot.
//   node tools/video.mjs plan                 finds the best two seconds of every shot
//   node tools/video.mjs shoot <format> <n>   draws shot n
//   node tools/video.mjs all                  everything, one after the other (about an hour without a graphics card)
//   node tools/video.mjs join <format>        puts cover and shots together with ffmpeg
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { enter, plan, shoot, skipTo, start } from './film.mjs';
const FORMAT = { wide: [1920, 1080, '1920x1080'], tall: [1080, 1620, '800x1200'] }, DIR = 'test-output/video';
/** Encounter, seconds, weapons, upgrades, whether only pictures with the boss count, earliest second. */
const SHOTS = [
  { k: 0, sec: 2.1, slots: ['snapwick', 'scattercoal'], from: 22, to: 60 },
  { k: 4, sec: 2.1, slots: ['tinderfork', 'scattercoal'], boss: true, from: 5, to: 60 },
  { k: 6, sec: 2.0, slots: ['scattercoal', 'snapwick'], from: 15, to: 80 },
  { k: 9, sec: 2.1, slots: ['burningglass', 'scattercoal'], boss: true, from: 6, to: 70 },
  { k: 13, sec: 2.1, slots: ['flarepot', 'scattercoal'], from: 15, to: 80 },
  { k: 14, sec: 2.0, slots: ['longmatch', 'tinderfork'], boss: true, from: 6, to: 80 },
  { k: 17, sec: 2.0, slots: ['tinderfork', 'scattercoal'], from: 10, to: 70 },
  { k: 19, sec: 2.6, slots: ['burningglass', 'flarepot'], boss: true, from: 6, to: 110 },
];
const [cmd, a, n] = process.argv.slice(2); mkdirSync(DIR, { recursive: true });
if (cmd === 'plan') { const { page, done } = await start(320, 180), best = await plan(page, SHOTS[+a]); writeFileSync(`${DIR}/plan${a}.json`, JSON.stringify(best)); console.log(a, best); await done(); }
if (cmd === 'shoot') { const [w, h] = FORMAT[a], c = SHOTS[+n], p = JSON.parse(readFileSync(`${DIR}/plan${n}.json`, 'utf8')), N = Math.round(c.sec * 60), t = Date.now(), { page, done, errs } = await start(w, h); await enter(page, c, p.seed); await skipTo(page, p.at); await shoot(page, `${DIR}/${a}${n}`, N, { step: Number(process.env.STEP ?? 1) }); console.log(a, n, `${N} pictures in ${((Date.now() - t) / 1000).toFixed(0)} s`, errs.length ? errs : 'ok'); await done(); }
if (cmd === 'join') { const [w, h, cover] = FORMAT[a], all = `${DIR}/${a}all`; rmSync(all, { recursive: true, force: true }); mkdirSync(all, { recursive: true }); mkdirSync('submission/videos', { recursive: true }); const files = []; for (let i = 0; i < SHOTS.length; i++) for (const f of readdirSync(`${DIR}/${a}${i}`).sort()) files.push(`${DIR}/${a}${i}/${f}`); writeFileSync(`${all}/list.txt`, files.map((f) => `file '${process.cwd()}/${f}'\nduration 0.0166667`).join('\n')); const target = `submission/videos/preview-${w}x${h}.mp4`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '60', '-t', '1.3', '-i', `submission/covers/${cover}.png`, '-f', 'concat', '-safe', '0', '-r', '60', '-i', `${all}/list.txt`, '-filter_complex', `[0:v]scale=${w}:${h}:flags=lanczos,setsar=1,fps=60,format=yuv420p[c];[1:v]scale=${w}:${h},setsar=1,fps=60,format=yuv420p[g];[c][g]xfade=transition=fade:duration=0.35:offset=0.95[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-maxrate', '20M', '-bufsize', '30M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target], { stdio: 'inherit' }); console.log(target); }
if (cmd === 'all') { const run = (...x) => execFileSync('node', ['tools/video.mjs', ...x], { stdio: 'inherit' }); for (let i = 0; i < SHOTS.length; i++) run('plan', String(i)); for (const f of Object.keys(FORMAT)) { for (let i = 0; i < SHOTS.length; i++) run('shoot', f, String(i)); run('join', f); } }
process.exit(0);
