// Sound of the trailer, computed like in the game: music layers, the air of each region and every sound the filmed play asked for.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { SR } from '../src/audio/dsp.ts';
import type { Layer } from '../src/audio/music.ts';
import { impulse, SOUNDS } from '../src/audio/sounds.ts';
import { make } from '../src/audio/worker.ts';

interface Heard { at: number; kind: 'play' | 'loop'; name: string; n: number | null; gain?: number; rate?: number; delay?: number; range?: number; wet?: number; key?: string; x?: number; y?: number; z?: number; ear: [number, number, number, number] }
interface Score { total: number; beat: number; cuts: { at: number; n: number; k: number; heard: Heard[] }[] }
const DIR = process.argv[2] ?? 'test-output/trailer', score = JSON.parse(readFileSync(`${DIR}/score.json`, 'utf8')) as Score, SEC = score.total / 60, N = Math.ceil(SEC * SR), beat = score.beat / 60;
const bus = (): [Float32Array, Float32Array] => [new Float32Array(N), new Float32Array(N)], dry = bus(), wet = bus(), mus = bus(), sat = (v: number): number => Math.max(0, Math.min(1, v));
/** Adds `d` from second t on; `env` shapes it over the time of the trailer. */
function add(out: [Float32Array, Float32Array], d: Float32Array, t: number, gain: number, pan = 0, rate = 1, dull = 1, env: ((t: number) => number) | null = null, loop = false, end = SEC): void {
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * 1.2, r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * 1.2, i0 = Math.round(t * SR), n = Math.min(N - i0, loop ? Math.round((end - t) * SR) : Math.floor(d.length / rate)); let lp = 0;
  for (let i = Math.max(0, -i0); i < n; i++) { const q = i * rate, j = Math.floor(q), f = q - j, a = d[j % d.length] ?? 0, b = d[(j + 1) % d.length] ?? 0; lp += (a + (b - a) * f - lp) * dull; const e = env ? env((i0 + i) / SR) : 1, v = lp * e; (out[0] as Float32Array)[i0 + i] = (out[0][i0 + i] ?? 0) + v * l; (out[1] as Float32Array)[i0 + i] = (out[1][i0 + i] ?? 0) + v * r; }
}
const bank = new Map<string, Float32Array>(), sound = (name: string, v: number): Float32Array | null => { if (!SOUNDS[name]) return null; const k = `${name}${v}`, o = bank.get(k) ?? make({ id: 0, kind: 'sfx', name, v }); bank.set(k, o); return o; };
/** From beat a to beat b, with ramps of the given length in beats. */
const span = (a: number, b: number, up = 0.5, down = 0.5) => (t: number): number => { const q = t / beat; return sat((q - a) / up) * sat((b - q) / down); };

// Music: the piece of the last region. Quiet at first, everything from the first shot on, one breath before the logo.
const layer = (l: Layer, env: (t: number) => number, gain: number, side?: 0 | 1, pan = 0): void => add(mus, make({ id: 0, kind: 'music', region: 3, layer: l, ...(side === undefined ? {} : { side }) }), 0, gain, pan, 1, 1, env, true);
layer('bed', span(0, 42, 2, 2), 0.8, 0, -0.5); layer('bed', span(0, 42, 2, 2), 0.8, 1, 0.5); layer('theme', (t) => Math.max(span(3, 12, 2, 1)(t) * 0.75, span(20, 37, 2, 0.3)(t) * 0.8, span(37, 42, 0.4, 1.5)(t)), 0.85);
layer('pulse', span(8, 37, 3, 0.2), 0.85); layer('drums', span(12, 37, 0.02, 0.1), 0.95); layer('peril', (t) => Math.max(span(16, 20, 1, 0.5)(t) * 0.6, span(28, 37, 4, 0.2)(t)), 0.8);
// The air of each region, changing with the cuts.
for (const c of score.cuts) { const from = c.at / 60, to = (c.at + c.n) / 60; add(dry, make({ id: 0, kind: 'amb', region: Math.floor(c.k / 5) }), from - 0.15 < 0 ? 0 : from - 0.15, 0.4, 0, 1, 1, (t) => sat((t - from + 0.15) / 0.15) * sat((to + 0.15 - t) / 0.15), true, Math.min(SEC, to + 0.15)); }
// What the play asked for.
let used = 0; const missing = new Set<string>();
for (const [ci, c] of score.cuts.entries()) {
  const last = new Map<string, number>(), loops = new Map<string, Heard[]>();
  c.heard.forEach((h, i) => {
    if (h.kind === 'loop') { const k = h.key ?? h.name; loops.set(k, [...(loops.get(k) ?? []), h]); return; }
    const d = sound(h.name, h.n ?? (i + ci) % Math.max(1, SOUNDS[h.name]?.n ?? 1)); if (!d) { missing.add(h.name); return; } if (h.at / 60 - (last.get(h.name) ?? -9) < 0.028) return; last.set(h.name, h.at / 60);
    let g = h.gain ?? 1, pan = 0, dull = 1, far = 0; if (h.x !== undefined) { const dx = h.x - h.ear[0], dz = (h.z ?? 0) - h.ear[2], dist = Math.hypot(dx, (h.y ?? h.ear[1]) - h.ear[1], dz), range = (h.range ?? 34) * 1.7; if (dist > range) return; far = sat(dist / 25); g *= 4.5 / (4.5 + 1.05 * Math.max(0, dist - 4.5)); pan = dist > 0.5 ? ((dx * Math.cos(h.ear[3]) - dz * Math.sin(h.ear[3])) / dist) * 0.8 : 0; dull = 0.15 + 0.85 * (1 - dist / range) ** 2; }
    const t = (c.at + h.at) / 60 + (h.delay ?? 0); add(dry, d, t, g, pan, h.rate ?? 1, dull); add(wet, d, t, g * (h.wet ?? 1) * 0.14 * (h.x !== undefined ? 0.7 + far : 0.45), pan, h.rate ?? 1, dull); used++;
  });
  for (const l of loops.values()) { const f = l[0]; if (!f) continue; const name = l.find((h) => SOUNDS[h.name])?.name, d = name ? sound(name, 0) : null; if (!d) continue; const g = new Float32Array(c.n + 1); let v = 0, i = 0; for (let k = 0; k <= c.n; k++) { while (i < l.length && (l[i]?.at ?? 1e9) <= k) v = l[i++]?.gain ?? 0; g[k] = v; } const s = c.at / 60; let e = 0; add(dry, d, s, 0.8, 0, 1, 0.7, (t) => { e += ((g[Math.min(c.n, Math.floor((t - s) * 60))] ?? 0) - e) * 0.001; return e; }, SOUNDS[name ?? '']?.loop ?? false, (c.at + c.n) / 60); used++; }
}
// Accents of the cut itself.
const hit = (name: string, b: number, gain: number, rate = 1): void => { const d = sound(name, 0); if (d) { add(dry, d, b * beat, gain, 0, rate); add(wet, d, b * beat, gain * 0.5, 0, rate); } };
hit('bell', 0.2, 0.6, 0.8); hit('bell', 6, 0.45, 0.8); hit('beacon', 11.2, 0.7); hit('crash', 12, 0.7); hit('quenchCall', 33.6, 0.5); hit('bell', 37, 1, 0.8); hit('crash', 37, 0.8, 0.8); hit('beacon', 37.4, 0.7);
const wav = (file: string, ch: [Float32Array, Float32Array]): void => { const n = ch[0].length, b = Buffer.alloc(44 + n * 8); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40); for (let i = 0; i < n; i++) { b.writeFloatLE(ch[0][i] ?? 0, 44 + i * 8); b.writeFloatLE(ch[1][i] ?? 0, 48 + i * 8); } writeFileSync(file, b); };
wav(`${DIR}/dry.wav`, dry); wav(`${DIR}/wet.wav`, wet); wav(`${DIR}/mus.wav`, mus); wav(`${DIR}/ir.wav`, impulse(2.4, 0.55, 31));
// Effects step back behind the music; the opening stays quiet on purpose, so the loudness is set by one single gain and not evened out.
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${DIR}/dry.wav`, '-i', `${DIR}/wet.wav`, '-i', `${DIR}/ir.wav`, '-i', `${DIR}/mus.wav`, '-filter_complex', `[1:a][2:a]afir=dry=1:wet=1:gtype=none:irgain=0.477[r];[0:a][r]amix=inputs=2:normalize=0,volume=0.45,acompressor=threshold=0.3:ratio=3:attack=4:release=120:knee=4,asplit[s][k];[3:a]volume=1.15[m];[m][k]sidechaincompress=threshold=0.2:ratio=2:attack=8:release=220[d];[s][d]amix=inputs=2:normalize=0,volume='0.5+0.5*min(1,max(0,(t-${(8 * beat).toFixed(2)})/${(4 * beat).toFixed(2)}))':eval=frame,highpass=f=36,bass=g=-5:f=95:w=0.7,treble=g=2.5:f=2500:w=0.6,aresample=48000`, '-c:a', 'pcm_f32le', '-ar', '48000', `${DIR}/mix.wav`], { stdio: 'inherit' });
const loud = (f: string): number => Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1] ?? Number.NaN);
let gain = -14.5 - loud(`${DIR}/mix.wav`); if (!Number.isFinite(gain)) throw new Error('loudness could not be measured');
for (let i = 0; i < 3; i++) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${DIR}/mix.wav`, '-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.8:level=0:attack=3:release=80,aresample=48000,afade=t=in:d=0.25,afade=t=out:st=${(SEC - 1.1).toFixed(2)}:d=1.1,atrim=0:${SEC}`, '-ar', '48000', `${DIR}/sound.wav`], { stdio: 'inherit' }); gain += -14.5 - loud(`${DIR}/sound.wav`);
}
console.log(`sound: ${used} effects`, missing.size ? `unknown: ${[...missing].join(', ')}` : '');
