import { Rng } from '../core/rng.ts';

/** Small offline synthesizer: every sound of the game is computed from these parts. */
export const SR = 32000;
/** The same echo at another sample rate; its loudness stays as it was. A convolver takes the rate of its context only. */
export function resample(d: Float32Array, rate: number): Float32Array {
  if (rate === SR) return d; const k = SR / rate, o = new Float32Array(Math.floor(d.length / k));
  for (let i = 0; i < o.length; i++) { const x = i * k, j = Math.floor(x), f = x - j, a = d[j] ?? 0; o[i] = (a + ((d[j + 1] ?? 0) - a) * f) * k; }
  return o;
}
const TAU = Math.PI * 2;
export type Env = (t: number) => number;
export const perc = (a: number, d: number): Env => (t) => (t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d));
export const swell = (a: number, h: number, r: number): Env => (t) => (t < 0 ? 0 : t < a ? 0.5 - 0.5 * Math.cos((Math.PI * t) / a) : t < a + h ? 1 : t < a + h + r ? 0.5 + 0.5 * Math.cos((Math.PI * (t - a - h)) / r) : 0);
export class Buf {
  readonly d: Float32Array; readonly rng: Rng; readonly sr = SR;
  constructor(sec: number, seed: number) { this.d = new Float32Array(Math.ceil(sec * SR)); this.rng = new Rng(seed); }
  /** Decaying partials: struck metal, wood, glass, bells. */
  modal(t0: number, f0: number, parts: readonly (readonly [number, number, number])[], amp = 1, jit = 0.01): this { const s = Math.floor(t0 * SR); for (const [r, a, dec] of parts) { const f = f0 * r * (1 + (this.rng.next() - 0.5) * jit); if (f > SR * 0.46) continue; const w = (TAU * f) / SR, c = 2 * Math.cos(w), k = Math.exp(-1 / (dec * SR)), n = Math.min(this.d.length - s, Math.ceil(dec * 7 * SR)); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), e = a * amp; for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; const j = s + i; this.d[j] = (this.d[j] as number) + y * e * Math.min(1, i / 24); e *= k; } } return this; }
  /** Sine whose pitch glides; `fm` adds a modulator (ratio, depth). */
  tone(t0: number, len: number, f: Env | number, env: Env, amp = 1, fm?: readonly [number, number, Env?], ph = 0): this { const s = Math.floor(t0 * SR), n = Math.min(this.d.length - s, Math.floor(len * SR)); let p = ph, m = 0; for (let i = 0; i < n; i++) { const t = i / SR, q = typeof f === 'number' ? f : f(t); p += (TAU * q) / SR; let x = p; if (fm) { m += (TAU * q * fm[0]) / SR; x += Math.sin(m) * fm[1] * (fm[2] ? fm[2](t) : 1); } const j = s + i; if (j >= 0) this.d[j] = (this.d[j] as number) + Math.sin(x) * env(t) * amp; } return this; }
  /** Band-limited sawtooth with vibrato, for strings, horns and voices. */
  saw(t0: number, len: number, f: Env | number, env: Env, amp = 1, det = 0): this { const s = Math.floor(t0 * SR), n = Math.min(this.d.length - s, Math.floor(len * SR)); let p = this.rng.next(); for (let i = 0; i < n; i++) { const t = i / SR, q = (typeof f === 'number' ? f : f(t)) * (1 + det), dt = q / SR; p += dt; if (p >= 1) p -= 1; let y = 2 * p - 1; if (p < dt) { const u = p / dt; y -= u + u - u * u - 1; } else if (p > 1 - dt) { const u = (p - 1) / dt; y -= u * u + u + u + 1; } const j = s + i; if (j >= 0) this.d[j] = (this.d[j] as number) + y * env(t) * amp; } return this; }
  /** Noise through a state-variable filter whose frequency may move. kind: 0 low, 1 band, 2 high. */
  noise(t0: number, len: number, kind: 0 | 1 | 2, f: Env | number, q: number, env: Env, amp = 1): this { const s = Math.floor(t0 * SR), n = Math.min(this.d.length - s, Math.floor(len * SR)); let lo = 0, bp = 0; const k = 1 / q; for (let i = 0; i < n; i++) { const t = i / SR, g = Math.tan(Math.PI * Math.min(0.45, (typeof f === 'number' ? f : f(t)) / SR)), x = this.rng.next() * 2 - 1, a1 = 1 / (1 + g * (g + k)), v3 = x - lo, v1 = a1 * bp + g * a1 * v3, v2 = lo + g * v1; bp = 2 * v1 - bp; lo = 2 * v2 - lo; const y = kind === 0 ? v2 : kind === 1 ? v1 * k : x - k * v1 - v2; const j = s + i; this.d[j] = (this.d[j] as number) + y * env(t) * amp; } return this; }
  /** Short clicks at random moments: fire crackle, insect legs, gravel. */
  crackle(t0: number, len: number, rate: number, env: Env, amp = 1, f = 2600): this { let t = t0; while (t < t0 + len) { t += -Math.log(1 - this.rng.next() * 0.999) / rate; const a = env(t - t0) * amp * (0.25 + this.rng.next() ** 3); if (a > 0.001 && t < t0 + len) this.modal(t, f * (0.5 + this.rng.next() * 1.3), [[1, a, 0.0016], [2.3, a * 0.6, 0.001]]); } return this; }
  filter(kind: 0 | 1 | 2, f: Env | number, q = 0.7): this { let lo = 0, bp = 0; const k = 1 / q; for (let i = 0; i < this.d.length; i++) { const g = Math.tan(Math.PI * Math.min(0.45, (typeof f === 'number' ? f : f(i / SR)) / SR)), x = this.d[i] as number, a1 = 1 / (1 + g * (g + k)), v3 = x - lo, v1 = a1 * bp + g * a1 * v3, v2 = lo + g * v1; bp = 2 * v1 - bp; lo = 2 * v2 - lo; this.d[i] = kind === 0 ? v2 : kind === 1 ? v1 * k : x - k * v1 - v2; } return this; }
  /** Vowel-like resonances. */
  formant(list: readonly (readonly [number, number, number])[]): this { const src = this.d.slice(); this.d.fill(0); for (const [f, q, a] of list) { let lo = 0, bp = 0; const g = Math.tan((Math.PI * f) / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)); for (let i = 0; i < src.length; i++) { const v3 = (src[i] as number) - lo, v1 = a1 * bp + g * a1 * v3, v2 = lo + g * v1; bp = 2 * v1 - bp; lo = 2 * v2 - lo; this.d[i] = (this.d[i] as number) + v1 * k * a; } } return this; }
  drive(k: number): this { for (let i = 0; i < this.d.length; i++) this.d[i] = Math.tanh((this.d[i] as number) * k); return this; }
  mul(env: Env): this { for (let i = 0; i < this.d.length; i++) this.d[i] = (this.d[i] as number) * env(i / SR); return this; }
  add(o: Buf, t0 = 0, a = 1): this { const s = Math.floor(t0 * SR); for (let i = 0; i < o.d.length && s + i < this.d.length; i++) this.d[s + i] = (this.d[s + i] as number) + (o.d[i] as number) * a; return this; }
  /** A few echoes that make a sound sit in a space of its own. */
  room(dt: number, fb: number, wet: number): this { const n = Math.floor(dt * SR), m = Math.floor(dt * 1.37 * SR); for (let i = n; i < this.d.length; i++) this.d[i] = (this.d[i] as number) + ((this.d[i - n] as number) * fb + (i >= m ? (this.d[i - m] as number) * fb * 0.7 : 0)) * wet; return this; }
  /** Sets the peak, removes the offset and ends without a click. */
  done(peak = 0.9, fade = 0.012): Float32Array { let m = 0, o = 0; for (const v of this.d) o += v; o /= this.d.length; for (let i = 0; i < this.d.length; i++) { const v = (this.d[i] as number) - o; this.d[i] = v; m = Math.max(m, Math.abs(v)); } const k = m > 0 ? peak / m : 0, f = Math.max(1, Math.floor(fade * SR)); for (let i = 0; i < this.d.length; i++) this.d[i] = (this.d[i] as number) * k * Math.min(1, (this.d.length - i) / f); return this.d; }
  /** Folds the tail over the start, so that the buffer loops without a seam. */
  loop(tail: number, peak = 0.8): Float32Array { const n = Math.floor(tail * SR), L = this.d.length - n; for (let i = 0; i < n; i++) { const w = i / n; this.d[i] = (this.d[i] as number) * Math.sin((w * Math.PI) / 2) + (this.d[L + i] as number) * Math.cos((w * Math.PI) / 2); } const out = this.d.slice(0, L); let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); for (let i = 0; i < L; i++) out[i] = ((out[i] as number) * peak) / (m || 1); return out; }
}
export const glide = (a: number, b: number, d: number): Env => (t) => b + (a - b) * Math.exp(-t / d);
export const line = (a: number, b: number, d: number): Env => (t) => a + (b - a) * Math.min(1, t / d);
export const flat: Env = () => 1;
