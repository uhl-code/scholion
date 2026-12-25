/** Bakes the light of the arenas into public/data/light/<arena>.bin (4 bytes per vertex). Runs four processes; skips arenas that did not change. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { bakeLevel } from '../src/world/bake.ts';
import { fixWinding } from '../src/world/finalize.ts';
import { lookOf } from '../src/world/look.ts';
import { ARENA_IDS, buildArena } from '../src/world/arenas/index.ts';

const args = process.argv.slice(2), shard = args.find((a) => a.startsWith('--shard=')), only = args.filter((a) => !a.startsWith('--')); mkdirSync('public/data/light', { recursive: true }); mkdirSync('.cache', { recursive: true });
const ids = ARENA_IDS.filter((i) => !only.length || only.includes(i));
if (!shard && ids.length > 1) {
  (globalThis as { __toolDone?: Promise<unknown> }).__toolDone = Promise.all([0, 1, 2, 3].map((k) => new Promise<void>((ok, no) => { spawn(process.execPath, ['tools/run.mjs', 'tools/bake-levels.ts', `--shard=${k}`, ...only], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error('bake failed')) : ok())); })));
} else {
  const k = shard ? Number(shard.slice(8)) : -1;
  ids.forEach((id, i) => {
    if (k >= 0 && i % 4 !== k) return; const l = buildArena(id); fixWinding(l); const h = createHash('sha1').update('v3').update(readFileSync('src/world/bake.ts')).update(JSON.stringify(lookOf(l.region).sun) + lookOf(l.region).sunColor + lookOf(l.region).sunK); for (const b of l.buckets) h.update(b.mat).update(Float32Array.from(b.pos)).update(Uint32Array.from(b.idx)); for (const d of l.dyns) for (const b of d.buckets) h.update(Float32Array.from(b.pos)); h.update(JSON.stringify(l.lamps));
    const key = h.digest('hex'), out = `public/data/light/${id}.bin`, stamp = `.cache/light-${id}`; if (existsSync(out) && existsSync(stamp) && readFileSync(stamp, 'utf8') === key) { console.log(`${id}: unchanged`); return; }
    const t = performance.now(), d = bakeLevel(l); writeFileSync(out, d); writeFileSync(stamp, key); console.log(`${id}: ${(d.length / 1024).toFixed(0)} KiB in ${((performance.now() - t) / 1000).toFixed(1)} s`);
  });
}
