/** The player's two hands in leather gloves, built on a real hand's skeleton: bone lengths, joint limits, fingers that close until they touch what they hold.
 *  Everything is described for a RIGHT hand: wrist at the origin, fingers towards -z, back of the hand up (+y), thumb on the left (-x). The left hand is drawn as its mirror image. Metres. */
import type { Blob, Hard, N3, Sculpt } from './defs.ts';

/** `bar` is what the hand closes around; `flex` holds fixed joint angles in degrees for fingers that do not. */
export interface HandPose { bar: { p: N3; d: N3; r: number }; flex: (readonly [number, number, number] | null)[]; spread: readonly number[]; thumb: readonly [N3, N3, N3, N3]; arm: N3 }
const add = (a: N3, b: N3, k = 1): N3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a: N3, b: N3): N3 => add(a, b, -1), dot = (a: N3, b: N3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: N3): number => Math.hypot(...a), unit = (a: N3): N3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a: N3, b: N3, t: number): N3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sat = (v: number): number => Math.min(1, Math.max(0, v)), step = (a: number, b: number, v: number): number => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); }, bump = (v: number, m: number, w: number): number => Math.exp(-(((v - m) / w) ** 2));

/** Knuckles, lengths of the three finger bones, thickness at each joint and the tip. Index, middle, ring, little finger. */
const KNUCKLE: readonly N3[] = [[-0.031, 0.0035, -0.09], [-0.0095, 0.0065, -0.094], [0.0118, 0.004, -0.0875], [0.0315, -0.0025, -0.077]];
const BONE: readonly N3[] = [[0.046, 0.027, 0.0205], [0.0505, 0.0315, 0.0215], [0.0465, 0.0295, 0.0215], [0.0365, 0.022, 0.0195]];
const THICK: readonly (readonly [number, number, number, number])[] = [[0.0116, 0.0109, 0.0097, 0.0082], [0.0118, 0.0112, 0.0099, 0.0084], [0.0112, 0.0105, 0.0094, 0.008], [0.0099, 0.0092, 0.0083, 0.0071]];
/** The four joints of a finger from its angles: it bends in the plane of its own direction and the palm. */
function finger(i: number, spread: number, a: readonly [number, number, number]): N3[] {
  const s = (spread * Math.PI) / 180, l: N3[] = [KNUCKLE[i] as N3]; let t = 0; a.forEach((d, k) => { t += (d * Math.PI) / 180; l.push(add(l[k] as N3, [Math.sin(s) * Math.cos(t), -Math.sin(t), -Math.cos(s) * Math.cos(t)], (BONE[i] as N3)[k] as number)); }); return l;
}
/** Closest distance between a finger bone and the axis of the bar. */
function gap(a: N3, b: N3, bar: HandPose['bar']): number { const d = unit(bar.d); let m = 1e9; for (let i = 0; i <= 12; i++) { const q = sub(mix(a, b, i / 12), bar.p); m = Math.min(m, len(sub(q, add([0, 0, 0], d, dot(q, d))))); } return m; }
/** Bends one joint after the other until the bone touches the bar or the joint can go no further. */
export function close(i: number, spread: number, bar: HandPose['bar']): [number, number, number] {
  const a: [number, number, number] = [8, 6, 4], most = [92, 108, 72]; for (let k = 0; k < 3; k++) for (; (a[k] as number) < (most[k] as number); a[k] = (a[k] as number) + 1) { const p = finger(i, spread, a), r = (THICK[i] as readonly number[])[k + 1] as number; if (gap(mix(p[k] as N3, p[k + 1] as N3, k ? 0.12 : 0.35), p[k + 1] as N3, bar) < bar.r + r * 0.93) break; } return a;
}
export const joints = (p: HandPose): N3[][] => [0, 1, 2, 3].map((i) => finger(i, p.spread[i] as number, p.flex[i] ?? close(i, p.spread[i] as number, p.bar)));

/** Left hand (as a right one): a fist around the bail of the lantern, thumb closed over the fingers. */
export const CARRY: HandPose = { bar: { p: [0, -0.0305, -0.086], d: [1, 0, 0], r: 0.0105 }, flex: [null, null, null, null], spread: [2, 0, -2, -5], thumb: [[-0.02, -0.01, -0.018], [-0.0435, -0.031, -0.048], [-0.0395, -0.0595, -0.0625], [-0.0175, -0.0712, -0.0705]], arm: [0.06, -0.08, 1] };
/** Right hand: pistol grip, index finger on the trigger, thumb along the other side. */
export const SHOOT: HandPose = { bar: { p: [0, -0.037, -0.078], d: [1, 0, 0.22], r: 0.0185 }, flex: [[11, 80, 34], null, null, null], spread: [3, 0, -1, -3], thumb: [[-0.02, -0.01, -0.018], [-0.0455, -0.029, -0.049], [-0.0475, -0.0575, -0.0665], [-0.0425, -0.0665, -0.0935]], arm: [0.36, 0.18, 0.92] };

const LEATHER: N3 = [0.066, 0.04, 0.025], LIGHT: N3 = [0.094, 0.058, 0.036], CLOTH: N3 = [0.05, 0.06, 0.077], LINING: N3 = [0.13, 0.092, 0.06];
/** Where the sleeve begins, measured along the forearm from the wrist. */
const HEM = 0.0755;
export function glove(pose: HandPose): Sculpt {
  const blobs: Blob[] = [], hard: Hard[] = [], put = (g: number, a: N3, b: N3, ra: number, rb: number, k: number, sq: N3 = [1, 1, 1], cut = false): void => { blobs.push({ bone: 0, a, b, ra, rb, k, cut, sq, g }); };
  const F = joints(pose), T = pose.thumb, arm = unit(pose.arm), W: N3 = [0, -0.005, 0.002], on = (q: number): N3 => add(W, arm, q);
  // 0: the palm with the ball of the thumb, the edge of the hand and the start of each finger.
  const carpal: N3[] = [[-0.0135, 0, -0.012], [-0.0045, 0.0015, -0.012], [0.005, 0.001, -0.012], [0.0135, -0.002, -0.01]];
  put(0, [0.001, -0.005, -0.022], [0.001, -0.0045, -0.066], 0.0125, 0.0135, 0.01, [1.75, 0.95, 1]);
  KNUCKLE.forEach((k, i) => { const r = THICK[i] as readonly number[], f = F[i] as N3[]; put(0, carpal[i] as N3, add(k, [0, -0.0035, 0.004]), 0.0105, (r[0] as number) * 0.98, 0.012); put(0, k, k, (r[0] as number) * 1.06, (r[0] as number) * 1.06, 0.007); put(0, k, mix(f[0] as N3, f[1] as N3, 0.42), (r[0] as number) * 0.97, (r[0] as number) * 0.95, 0.008); });
  put(0, [-0.023, -0.0095, -0.079], [0.026, -0.011, -0.067], 0.0088, 0.0082, 0.01);
  put(0, add(T[0], [0.003, -0.002, 0.002]), mix(T[0], T[1], 0.85), 0.0158, 0.0134, 0.013); put(0, [-0.01, -0.0135, -0.026], [-0.0145, -0.0145, -0.046], 0.0122, 0.0105, 0.012); put(0, [0.0185, -0.0095, -0.014], [0.0285, -0.0095, -0.055], 0.0136, 0.0118, 0.012);
  put(0, mix(T[0], T[1], 0.72), [-0.0265, -0.004, -0.062], 0.0088, 0.0088, 0.014); // the skin between thumb and index finger
  put(0, [0, -0.0035, -0.014], on(0.03), 0.0212, 0.0222, 0.014, [1.24, 0.88, 1]);
  // 1 to 4: fingers, 5: thumb. Each is one soft chain of its own, so that neighbours only touch.
  F.forEach((f, i) => { const r = THICK[i] as readonly [number, number, number, number]; for (let k = 0; k < 3; k++) put(i + 1, f[k] as N3, f[k + 1] as N3, (r[k] as number) * 0.985, (r[k + 1] as number) * (k === 2 ? 1 : 0.965), 0.004); for (const k of [1, 2]) put(i + 1, f[k] as N3, f[k] as N3, (r[k] as number) * 1.045, (r[k] as number) * 1.045, 0.004); });
  put(5, T[0], T[1], 0.0135, 0.0122, 0.005); put(5, T[1], T[2], 0.0116, 0.0106, 0.005); put(5, T[2], T[3], 0.0108, 0.0078, 0.004); put(5, T[1], T[1], 0.0127, 0.0127, 0.005); put(5, T[2], T[2], 0.0114, 0.0114, 0.004); put(5, mix(T[2], T[3], 0.55), mix(T[2], T[3], 0.6), 0.0104, 0.0102, 0.004);
  // 6: the flared cuff of the glove, open at its end; 7: strap; 8: coat sleeve, turned up, also open.
  put(6, on(0.02), on(0.074), 0.0236, 0.0335, 0.006, [1.17, 0.95, 1]); put(6, on(0.0725), on(0.0745), 0.0345, 0.0345, 0.003, [1.17, 0.95, 1]); put(7, on(0.0315), on(0.0405), 0.0266, 0.0281, 0.002, [1.17, 0.95, 1]);
  put(8, on(0.1), on(0.32), 0.0452, 0.06, 0.004, [1.05, 0.98, 1]); put(8, on(0.06), on(0.132), 0.048, 0.05, 0.003, [1.05, 0.98, 1]); put(8, on(HEM - 0.004), on(HEM + 0.012), 0.0428, 0.03, 0.002, [1.05, 0.98, 1], true); put(8, on(HEM - 0.6), on(HEM - 0.6), 0.6, 0.6, 0.002, [1, 1, 1], true);
  const side = unit([arm[2], 0, -arm[0]]), up = unit([-arm[0] * arm[1], 1 - arm[1] * arm[1], -arm[2] * arm[1]]), pitch = Math.atan2(arm[1], Math.hypot(arm[0], arm[2])), yaw = Math.atan2(arm[0], arm[2]);
  const at = (q: number, x: number, y: number): N3 => add(add(on(q), side, x), up, y); hard.push({ bone: 0, kind: 'box', p: at(0.036, 0, 0.0268), size: [0.021, 0.0042, 0.0165], rot: [-pitch, yaw, 0], tint: [0.5, 0.33, 0.12], emit: 0, metal: 1 }, { bone: 0, kind: 'box', p: at(0.036, 0, 0.0284), size: [0.0125, 0.0026, 0.0085], rot: [-pitch, yaw, 0], tint: [0.05, 0.028, 0.016], emit: 0, metal: 0 }, { bone: 0, kind: 'box', p: at(0.036, 0.001, 0.0296), size: [0.014, 0.0016, 0.0021], rot: [-pitch, yaw, 0], tint: [0.5, 0.33, 0.12], emit: 0, metal: 1 });
  for (const q of [0.102, 0.124]) hard.push({ bone: 0, kind: 'lathe', p: at(q, 0.026, 0.0425), size: [1, 1, 1], rot: [0, 0, -0.55], prof: [[0.0001, 0.0042], [0.003, 0.0036], [0.0052, 0.0044], [0.0062, 0.0028], [0.0062, -0.004]], tint: [0.42, 0.28, 0.11], emit: 0, metal: 1, seg: 12 });
  // Where a point lies on the nearest finger: which one, along it (0 knuckle, 1, 2 joints, 3 tip), sideways and towards the back.
  const chains = [...F, [T[0], T[1], T[2], T[3]]].map((c, i) => c.slice(0, 3).map((a, k) => { const b = c[k + 1] as N3, d = sub(b, a), l = len(d), ax = unit(d), lat = unit(i < 4 ? sub([1, 0, 0], add([0, 0, 0], ax, ax[0])) : [ax[2], 0, -ax[0]]); return { i, k, a, ax, l, lat, back: unit([lat[1] * ax[2] - lat[2] * ax[1], lat[2] * ax[0] - lat[0] * ax[2], lat[0] * ax[1] - lat[1] * ax[0]]) }; })).flat();
  const where = (p: N3): { i: number; s: number; x: number; y: number; d: number } => { let m = { i: -1, s: 0, x: 0, y: 0, d: 1e9 }; for (const c of chains) { const q = sub(p, c.a), t = sat(dot(q, c.ax) / c.l), e = add(q, c.ax, -t * c.l), d = len(e); if (d < m.d) m = { i: c.i, s: c.k + t, x: dot(e, c.lat), y: -dot(e, c.back), d }; } return m; };
  const along = (p: N3): number => dot(sub(p, W), arm), seams = [-0.0205, 0.001, 0.0215], fold = (p: N3): number => along(p) * 118 + Math.sin(p[1] * 38 + p[0] * 21) * 1.7;
  const r8 = (p: N3, q: number): number => { const e = sub(sub(p, W), add([0, 0, 0], arm, q)); return Math.hypot(e[0] / 1.05, e[1] / 0.98, e[2]); }, band = (a: number, b: number, v: number): number => step(a - 0.0016, a + 0.0016, v) * step(b + 0.0016, b - 0.0016, v);
  const dent = (x: number, y: number, z: number): number => {
    const p: N3 = [x, y, z], q = along(p); let d = 0;
    if (q > HEM && r8(p, q) > 0.0425) { d = q > 0.137 ? 0.0036 * Math.sin(fold(p)) * step(0.137, 0.165, q) + 0.0014 * Math.sin(q * 260 - y * 90) * step(0.137, 0.165, q) : -0.0013 * (bump(q, HEM + 0.008, 0.0024) + bump(q, 0.128, 0.0024)); return -d; }
    if (q > -0.004) return -(0.0011 * Math.sin(q * 520 + Math.sin(x * 90) * 1.6) * step(-0.004, 0.006, q) * step(0.03, 0.022, q) + 0.0007 * Math.sin(q * 300 + x * 60) * step(0.043, 0.05, q) - 0.0013 * bump(q, 0.067, 0.0022));
    const w = where(p); if (y > 0 && z > -0.082 && z < -0.022) for (const s of seams) d += 0.0011 * bump(x + (z + 0.05) * (s * 9), s, 0.002) * step(-0.08, -0.07, z) * step(-0.024, -0.034, z); // three raised seams on the back
    if (w.i >= 0 && w.i < 4 && w.s > 0.35) { for (const j of [1, 2]) { const t = (w.s - j) * ((BONE[w.i] as N3)[j - (w.s < j ? 1 : 0)] as number); d += 0.0006 * Math.cos(t * 900) * bump(t, 0, 0.0075) * step(0.005, -0.004, w.y); } }
    if (w.i === 4 && w.s > 0.7) d += 0.0005 * Math.cos((w.s - 2) * 0.032 * 900) * bump(w.s, 2, 0.3); return -d;
  };
  const paint = (x: number, y: number, z: number, t: N3): N3 => {
    const p: N3 = [x, y, z], q = along(p), r = r8(p, q), m = (k: number, c: N3 = t): N3 => [c[0] * k, c[1] * k, c[2] * k];
    if (q > HEM - 0.002 && r > 0.0405) return mix([0.02, 0.014, 0.01], mix(mix(LINING, [0.045, 0.03, 0.022], sat(bump(q, HEM + 0.008, 0.0024) + bump(q, 0.128, 0.0024)) * 0.8), m(0.85 + 0.25 * Math.sin(fold(p)), CLOTH), step(0.134, 0.139, q)), step(0.0415, 0.0445, r));
    if (q > -0.004) return mix(m(1 - 0.45 * bump(q, 0.067, 0.0026)), [0.018, 0.011, 0.009], band(0.0305, 0.0415, q));
    const w = where(p); let k = 1, worn = 0; if (y > 0 && z > -0.08 && z < -0.026) for (const s of seams) k *= 1 - 0.5 * bump(Math.abs(x + (z + 0.05) * (s * 9) - s), 0.0036, 0.0013);
    if (w.i >= 0 && w.i < 4) { const th = (THICK[w.i] as readonly number[])[Math.min(3, Math.round(w.s))] as number; if (w.s > 0.5 && Math.abs(w.x) > th * 0.6) k *= 1 - 0.42 * bump(w.y, 0, 0.0013); if (w.y > 0) worn = 0.75 * bump(w.s, 1, 0.22) + 0.35 * bump(w.s, 2, 0.2); if (w.s < 0.4 && y > 0) worn = Math.max(worn, 0.6 * bump(w.d, 0.0118, 0.004) * bump(w.s, 0, 0.3)); if (w.y < 0 && w.s > 2.2) k *= 0.72; } else if (w.i === 4) { if (w.s > 1) worn = 0.45 * bump(w.s, 2, 0.25); if (w.s > 2.5) k *= 0.8; }
    return [t[0] * k * (1 + worn * 1.5), t[1] * k * (1 + worn * 1.6), t[2] * k * (1 + worn * 1.6)];
  };
  return { bones: [{ name: 'root', parent: -1, p: [0, 0, 0] }], blobs, rags: [], hard, cell: 0.0026, rough: 0.0003, tint: LEATHER, tint2: LIGHT, scale: 1, dent, paint, coarse: { g: 8, k: 1.8 } };
}
