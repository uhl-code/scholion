import { Buf, SR, flat, glide, perc, swell } from './dsp.ts';
import type { Env } from './dsp.ts';
import { BELL } from './sounds.ts';

/** One piece per region, each a loop of eight bars in layers that the game fades with the danger. */
export interface Piece { bpm: number; root: number; chords: readonly (readonly number[])[]; bass: readonly number[]; melody: readonly (readonly [number, number, number])[]; pulse: readonly number[] }
export const LAYERS = ['bed', 'theme', 'pulse', 'drums', 'peril'] as const;
export type Layer = (typeof LAYERS)[number];
// Semitones above the root; melody entries are [beat, length, semitone].
export const PIECES: readonly Piece[] = [
  { bpm: 76, root: 146.83, chords: [[0, 3, 7, 14], [0, 3, 7, 10], [-4, 0, 3, 7], [-4, 0, 3, 8], [-7, 0, 5, 8], [-7, -2, 5, 8], [-5, 2, 7, 10], [-5, -1, 7, 11]], bass: [0, 0, -4, -4, -7, -7, -5, -5], melody: [[0, 3, 7], [3, 1, 8], [4, 4, 7], [8, 2, 3], [10, 2, 5], [12, 4, 7], [16, 3, 8], [19, 1, 7], [20, 2, 5], [22, 2, 3], [24, 3, 2], [27, 1, 3], [28, 4, -1]], pulse: [0, 0, 7, 0, 0, 3, 0, 7] },
  { bpm: 66, root: 110, chords: [[0, 7, 12, 15], [0, 7, 12, 13], [-2, 5, 10, 14], [-2, 5, 8, 14], [-4, 3, 8, 12], [-4, 3, 8, 15], [-5, 2, 7, 14], [-5, 2, 8, 11]], bass: [0, 0, -2, -2, -4, -4, -5, -5], melody: [[0, 4, 12], [4, 2, 13], [6, 2, 12], [8, 4, 10], [12, 4, 14], [16, 3, 15], [19, 1, 14], [20, 4, 12], [24, 4, 11], [28, 4, 14]], pulse: [0, 12, 7, 12, 0, 12, 7, 13] },
  { bpm: 92, root: 130.81, chords: [[0, 3, 7, 9], [0, 3, 6, 9], [-1, 2, 5, 8], [-1, 3, 6, 9], [-3, 1, 4, 9], [-3, 0, 4, 9], [-5, 1, 5, 8], [-5, -1, 5, 7]], bass: [0, 0, -1, -1, -3, -3, -5, -5], melody: [[0, 1, 12], [1, 1, 9], [2, 2, 7], [5, 1, 6], [6, 2, 7], [8, 1, 11], [9, 1, 8], [10, 3, 5], [16, 1, 13], [17, 1, 9], [18, 2, 7], [21, 1, 4], [22, 2, 9], [24, 2, 8], [26, 2, 5], [28, 3, 7]], pulse: [0, 3, 6, 9, 0, 3, 9, 6] },
  { bpm: 84, root: 98, chords: [[0, 7, 12, 15], [0, 7, 14, 15], [-4, 3, 8, 12], [-4, 3, 10, 12], [3, 7, 10, 15], [3, 7, 10, 14], [-2, 5, 10, 14], [-1, 5, 8, 14]], bass: [0, 0, -4, -4, 3, 3, -2, -1], melody: [[0, 2, 12], [2, 1, 14], [3, 1, 15], [4, 4, 19], [8, 2, 15], [10, 2, 14], [12, 4, 12], [16, 2, 15], [18, 2, 19], [20, 3, 22], [23, 1, 20], [24, 4, 19], [28, 2, 17], [30, 2, 14]], pulse: [0, 7, 12, 7, 0, 7, 15, 7] },
];
const semi = (root: number, s: number): number => root * 2 ** (s / 12);
export const lengthOf = (p: Piece): number => (32 * 60) / p.bpm;

/** Bowed string section: detuned saws, slow vibrato, soft attack. */
function strings(b: Buf, t: number, len: number, f: number, amp: number, a = 0.5, r = 0.9): void { const e = swell(a, Math.max(0.01, len - a), r); for (const d of [-0.0065, 0.0018, 0.0071]) { const p = b.rng.next() * 6; b.saw(t, len + r, (q) => f * (1 + 0.0035 * Math.sin(q * 30 + p) * Math.min(1, q)), e, amp / 3, d); } }
function drum(b: Buf, t: number, f: number, dec: number, amp: number): void { b.tone(t, dec * 5, glide(f * 2.1, f, 0.03), perc(0.002, dec), amp).noise(t, 0.12, 0, glide(1600, 200, 0.02), 0.8, perc(0.001, 0.02), amp * 0.6); }
/** Renders one layer with a tail that is folded over the start, so the loop has no seam. */
export function renderLayer(p: Piece, layer: Layer, seed: number, only?: 0 | 1): Float32Array {
  const beat = 60 / p.bpm, bar = beat * 4, L = lengthOf(p), tail = 3, b = new Buf(L + tail, seed), R = p.root;
  if (layer === 'bed') {
    p.chords.forEach((c, i) => { c.forEach((s, k) => { if (only !== undefined && k % 2 !== only) return; strings(b, i * bar, bar, semi(R, s), 0.24 - k * 0.02, 1.1, 1.5); }); }); b.filter(0, (t) => 780 + 320 * Math.sin((t / L) * Math.PI * 2), 0.8);
    p.bass.forEach((s, i) => { b.tone(i * bar, bar + 0.6, semi(R, s) / 2, swell(0.4, bar - 0.5, 0.7), 0.3).tone(i * bar, bar + 0.6, semi(R, s) / 4, swell(0.4, bar - 0.5, 0.7), 0.22); });
  } else if (layer === 'theme') {
    // The melody that the whole game shares in shape: voices far away, doubled by a bell.
    const v = new Buf(L + tail, seed + 3); for (const [at, len, s] of p.melody) strings(v, at * beat, len * beat, semi(R, s) * 2, 0.5, 0.22, 0.6); v.formant([[520, 5, 1], [1080, 7, 0.75], [2650, 8, 0.25]]); b.add(v, 0, 1); for (const [at, , s] of p.melody) if (at % 4 === 0) b.modal(at * beat, semi(R, s) * 2, BELL.map((q) => [q[0], q[1] * 0.35, q[2] * 0.4] as [number, number, number]), 0.12);
  } else if (layer === 'pulse') {
    for (let i = 0; i < 64; i++) { const s = p.pulse[i % 8] ?? 0, ch = p.bass[Math.floor(i / 8)] ?? 0, at = i * beat * 0.5, acc = i % 8 === 0 ? 1 : i % 2 === 0 ? 0.75 : 0.5; for (const d of [-0.004, 0.005]) b.saw(at, 0.35, semi(R, s + ch) / 2, perc(0.012, 0.09), 0.4 * acc, d); } b.filter(0, (t) => 600 + 450 * (0.5 - 0.5 * Math.cos((t / L) * Math.PI * 4)), 1.6);
  } else if (layer === 'drums') {
    for (let k = 0; k < 8; k++) { const t = k * bar; drum(b, t, 48, 0.32, 1.2); drum(b, t + beat * 1.5, 56, 0.2, 0.7); drum(b, t + beat * 2, 48, 0.28, 1); drum(b, t + beat * 3.5, 64, 0.16, 0.7); if (k % 2) { drum(b, t + beat * 3, 72, 0.14, 0.6); drum(b, t + beat * 3.25, 72, 0.14, 0.5); } for (let i = 0; i < 8; i++) b.noise(t + i * beat * 0.5, 0.09, 1, i % 2 ? 2800 : 1700, 1.6, perc(0.002, i % 2 ? 0.018 : 0.035), i % 4 === 2 ? 0.55 : 0.22); }
  } else {
    // Peril: low brass that leans on the chord and a rising second above it.
    p.chords.forEach((c, i) => { const t = i * bar; for (const s of [c[0] ?? 0, (c[0] ?? 0) + 7]) for (const [q, l, a] of [[0, 1.6, 1], [2.5, 0.4, 0.7], [3, 0.9, 0.9]] as const) { const e: Env = swell(0.05, l * beat * 0.7, 0.25); for (const d of [-0.005, 0.004]) b.saw(t + q * beat, l * beat + 0.3, semi(R, s) / 2, e, 0.34 * a, d); } strings(b, t, bar, semi(R, (c[2] ?? 7) + 12), 0.16, bar * 0.7, 0.3); strings(b, t, bar, semi(R, (c[2] ?? 7) + 13), 0.1, bar * 0.85, 0.25); }); b.filter(0, 1500, 0.9).drive(1.5);
  }
  void flat; void SR; return b.loop(tail, layer === 'bed' ? 0.5 : layer === 'theme' ? 0.42 : layer === 'pulse' ? 0.45 : layer === 'drums' ? 0.75 : 0.5);
}
