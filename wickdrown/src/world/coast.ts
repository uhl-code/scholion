/** Building kit of the lighthouse: black rock, basalt, wrecks, iron and glass. */
import type { Builder, Mat } from './builder.ts';
import { chain, lantern, rgb } from './kit.ts';

export const PALE = 0xdfe6ff, EMBER = 0xff8a4c;
type P3 = [number, number, number];
/** Six-sided column with a flat, slightly tilted top. */
export function hexagon(b: Builder, x: number, y0: number, z: number, r: number, h: number, yaw = 0, mat: Mat = 'crag', tint = 1): void {
  const p = (i: number, y: number, k = 1): P3 => { const a = yaw + (i * Math.PI) / 3; return [x + Math.cos(a) * r * k, y, z + Math.sin(a) * r * k]; }, t = y0 + h, lip = Math.min(0.09, r * 0.12), top = (i: number): number => t + Math.cos(yaw * 7 + i) * r * 0.03, j = 1 - lip / r;
  for (let i = 0; i < 6; i++) { const s = tint * (0.82 + 0.1 * ((i * 7) % 3)); b.quad(mat, [p(i + 1, y0), p(i, y0), p(i, top(i) - lip), p(i + 1, top(i + 1) - lip)], { tint: s }); b.quad(mat, [p(i + 1, top(i + 1) - lip), p(i, top(i) - lip), p(i, top(i), j), p(i + 1, top(i + 1), j)], { tint: s * 1.25 }); }
  for (let i = 0; i < 6; i += 2) b.quad(mat, [[x, t, z], p(i + 2, top(i + 2), j), p(i + 1, top(i + 1), j), p(i, top(i), j)], { tint: tint * 1.1 });
}
/** Six-sided collider. A little wider than the column, so that no seam is left to stumble over. */
function prism(b: Builder, x: number, y0: number, z: number, r: number, h: number): void {
  const p: number[] = [], q: number[] = []; for (const y of [y0, y0 + h]) for (let i = 0; i < 6; i++) p.push(x + Math.cos((i * Math.PI) / 3) * r, y, z + Math.sin((i * Math.PI) / 3) * r);
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; q.push(i, i + 6, j + 6, i, j + 6, j); } for (let i = 1; i < 5; i++) q.push(6, 6 + i + 1, 6 + i); b.collTri(b.top, p, q);
}
/** Field of basalt columns inside `inside`, tops at `top`; the last ones are lower, like broken teeth. */
export function basalt(b: Builder, x0: number, z0: number, x1: number, z1: number, r: number, top: (x: number, z: number) => number | null, deep = 4, collide = true): void {
  const dx = r * 1.5, dz = r * 1.732; let i = 0; for (let x = x0; x <= x1; x += dx, i++) for (let z = z0 + (i % 2 ? dz / 2 : 0); z <= z1; z += dz) { const t = top(x, z); if (t === null) continue; hexagon(b, x, t - deep, z, r * 0.985, deep, 0, 'crag', b.rng.range(0.8, 1.15)); if (collide) prism(b, x, t - deep, z, r * 1.02, deep); }
}
/** Wall or needle of piled rock. */
export function crags(b: Builder, x: number, y: number, z: number, w: number, h: number, n = 5, solid = true, mat: Mat = 'rock'): void {
  const r = b.rng; for (let i = 0; i < n; i++) { const u = i / Math.max(1, n - 1), s = 1 - u * 0.62, a = r.next() * 6.28, q = w * 0.24 * s; b.boulder(mat, x + Math.cos(a) * q, y + h * u * 0.78, z + Math.sin(a) * q, w * 0.52 * s * r.range(0.85, 1.15), (h / n) * 1.25 * r.range(0.9, 1.2), w * 0.5 * s * r.range(0.8, 1.15), { jit: 0.28, yaw: r.next() * 6, tint: r.range(0.8, 1.1) }, 9); }
  if (solid) b.solid(x, y + h / 2 - 0.4, z, w * 0.86, h + 0.4, w * 0.82, { yaw: 0.4 });
}
/** Ribs and planks of a stranded ship, keel along z. */
export function wreck(b: Builder, x: number, y: number, z: number, yaw: number, l = 16, w = 5, roll = 0.18, solid = true): void {
  const r = b.rng; b.tilt(x, y, z, 0.03, yaw, roll, () => {
    b.beam('planks', 0, 0.1, -l / 2, 0, 0.5, l / 2, 0.42, 0.5, { tint: 0.6 }); const n = Math.round(l / 1.15), prof = (u: number): number => 1 - Math.abs(u) ** 2.4 * 0.75;
    for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, zz = (u * l) / 2, k = prof(u); for (const s of [-1, 1]) { const gone = r.next(), h = (gone < 0.25 ? 0.45 : gone < 0.5 ? 0.75 : 1) * w * 0.72; const pts: P3[] = []; for (let q = 0; q <= 5; q++) { const a = (q / 5) * 1.75 * (h / (w * 0.72)); pts.push([s * Math.sin(Math.min(1.571, a)) * w * 0.5 * k, 0.2 + (1 - Math.cos(Math.min(1.571, a))) * w * 0.5 + Math.max(0, a - 1.571) * w * 0.8, zz]); } b.tube('planks', pts, [0.19, 0.18, 0.17, 0.15, 0.13, 0.1], 5, { tint: r.range(0.55, 0.8) }); } }
    for (const s of [-1, 1]) for (let q = 1; q < 5; q++) { const a = q * 0.36; let i = 0; while (i < n) { const len = 2 + r.int(4); if (r.next() < 0.72 - q * 0.07) { const at = (j: number): P3 => { const u = (Math.min(n, j) / n) * 2 - 1, k = prof(u); return [s * (Math.sin(a) * w * 0.5 * k + 0.13), 0.2 + (1 - Math.cos(a)) * w * 0.5, (u * l) / 2]; }; for (let j = i; j < Math.min(n, i + len); j++) { const c = at(j), d = at(j + 1); b.beam('boards', c[0], c[1], c[2], d[0], d[1], d[2], 0.07, 0.36, { tint: r.range(0.6, 0.95), bevel: 0 }); } } i += len + 1; } }
    b.lathe('planks', 0, 0.6, l * 0.06, [[0.26, 0], [0.22, 2], [0.2, 5.6], [0.05, 6.2]], 8, { tint: 0.65, roll: 0.24 });
  });
  if (solid) for (const s of [-1, 1]) b.solid(x + Math.cos(yaw) * s * w * 0.42, y + w * 0.3, z - Math.sin(yaw) * s * w * 0.42, 0.7, w * 0.75, l * 0.82, { yaw });
}
/** Iron railing between two points; `tall` also stops jumps. */
export function railing(b: Builder, x0: number, z0: number, x1: number, z1: number, y: number, tall = true, bent = 0.1): void { const l = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), n = Math.max(1, Math.round(l / 1.5)); b.at((x0 + x1) / 2, y, (z0 + z1) / 2, yaw, () => { for (let i = 0; i <= n; i++) { const u = (i / n - 0.5) * l; b.box('rust', u, 0.55, 0, 0.09, 1.15, 0.09, { roll: b.rng.range(-bent, bent), bevel: 0.015, tint: 0.7 }); b.boulder('rust', u, 1.16, 0, 0.09, 0.09, 0.09, { jit: 0, tint: 0.8 }, 5); } for (const h of [0.42, 0.78, 1.1]) for (let i = 0; i < n; i++) if (b.rng.next() > bent * 0.8) b.beam('rust', (i / n - 0.5) * l, h, 0, ((i + 1) / n - 0.5) * l, h + b.rng.range(-bent, bent) * 0.3, 0, h > 1 ? 0.07 : 0.045, h > 1 ? 0.06 : 0.045, { bevel: 0, tint: 0.7 }); b.solid(0, tall ? 1.7 : 0.55, 0, l, tall ? 3.6 : 1.1, 0.2); }); }
/** Plates of riveted iron. */
export function plates(b: Builder, x: number, y: number, z: number, w: number, d: number, tint = 0.8): void { const nx = Math.max(1, Math.round(w / 1.6)), nz = Math.max(1, Math.round(d / 1.6)); for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { const px = x + ((i + 0.5) / nx - 0.5) * w, pz = z + ((k + 0.5) / nz - 0.5) * d; b.box(b.rng.next() < 0.75 ? 'iron' : 'rust', px, y, pz, w / nx - 0.03, 0.07, d / nz - 0.03, { bevel: 0.014, tint: tint * b.rng.range(0.7, 1.1), bottom: false }); } }
/** Great lens of rings of glass in a brass cage; its flame is dead unless `lit`. */
export function lens(b: Builder, x: number, y: number, z: number, s = 1, lit = false): void {
  b.lathe('iron', x, y, z, [[1.5 * s, 0], [1.5 * s, 0.18 * s], [1.1 * s, 0.3 * s], [0.8 * s, 0.9 * s], [1.05 * s, 1.1 * s], [1.05 * s, 1.2 * s]], 18, { tint: 0.7 }); const c = y + 2.75 * s, H = 1.45 * s, R = (t: number): number => (0.72 + 0.5 * Math.sqrt(Math.max(0, 1 - t * t))) * s;
  for (let k = -5; k <= 5; k++) { const t = k / 5.6, w = 0.115 * s, r0 = R(t); b.lathe('glass', x, c + t * H, z, [[r0 - 0.08 * s, -w], [r0 + 0.02 * s, -w * 0.9], [r0 + 0.16 * s, 0], [r0 + 0.02 * s, w * 0.9], [r0 - 0.08 * s, w]], 22, { tint: [0.34, 0.42, 0.5] }); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, p: P3[] = []; for (let k = 0; k <= 8; k++) { const t = (k / 4 - 1) * 0.98; p.push([x + Math.cos(a) * (R(t) + 0.2 * s), c + t * H, z + Math.sin(a) * (R(t) + 0.2 * s)]); } b.tube('brass', p, 0.045 * s, 5, { tint: 0.9 }); } for (const t of [-1, 1]) b.lathe('brass', x, c + t * H * 0.98, z, [[0.5 * s, -0.05 * s], [0.98 * s, -0.06 * s], [1 * s, 0.06 * s], [0.5 * s, 0.07 * s]], 20);
  b.lathe('brass', x, c + H, z, [[0.9 * s, 0], [0.5 * s, 0.3 * s], [0.14 * s, 0.5 * s], [0.18 * s, 0.7 * s], [0.02, 0.9 * s]], 14, { tint: 0.8 }); if (lit) { b.lathe('glow', x, c - 0.5 * s, z, [[0.02, 0], [0.24 * s, 0.25 * s], [0.18 * s, 0.7 * s], [0.02, 1.1 * s]], 10, { tint: rgb(EMBER, 1.6) }); b.lamp(x, c, z, EMBER, 14 * s, 20, true, 0.1); } else b.lathe('crag', x, c - 0.5 * s, z, [[0.02, 0], [0.2 * s, 0.2 * s], [0.12 * s, 0.7 * s], [0.02, 0.9 * s]], 8, { tint: 0.25 });
}
/** Small signal lamp with a lens, waiting to be fed. Counts as a beacon. */
export function signal(b: Builder, x: number, y: number, z: number, yaw = 0): void {
  b.lathe('iron', x, y, z, [[0.75, 0], [0.72, 0.16], [0.4, 0.26], [0.26, 0.6], [0.24, 1], [0.42, 1.12]], 12, { tint: 0.8 }); b.at(x, y, z, yaw, () => { for (const s of [-1, 1]) b.tube('brass', [[s * 0.2, 1.05, 0], [s * 0.62, 1.2, 0], [s * 0.66, 1.7, 0], [s * 0.6, 2.1, 0]], 0.045, 5); for (let k = 0; k < 4; k++) { const R = 0.56 - k * 0.12, p: P3[] = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.283; p.push([Math.cos(a) * R, 1.72 + Math.sin(a) * R, -0.3 + k * 0.05]); } b.tube(k % 2 ? 'glass' : 'brass', p, 0.04, 5, { tint: k % 2 ? [0.4, 0.5, 0.6] : 0.9 }); } }); b.solid(x, y + 0.7, z, 0.8, 1.4, 0.8); b.data.beacons.push(b.world(x, y, z));
}
/** Lighthouse for the distance or for the middle of the bay. */
export function tower(b: Builder, x: number, y: number, z: number, h: number, s = 1): void {
  b.lathe('ashlar', x, y, z, [[3.6 * s, -4], [3.3 * s, 0], [2.7 * s, h * 0.35], [2.25 * s, h * 0.75], [2.1 * s, h], [2.9 * s, h + 0.6 * s], [2.9 * s, h + 0.95 * s]], 18, { tint: 0.85 }); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; b.box('stone', x + Math.cos(a) * 2.55 * s, y + h + 0.1 * s, z + Math.sin(a) * 2.55 * s, 0.7 * s, 0.7 * s, 0.35 * s, { yaw: -a, tint: 0.7 }); b.box('rust', x + Math.cos(a) * 2.75 * s, y + h + 1.5 * s, z + Math.sin(a) * 2.75 * s, 0.07 * s, 1.1 * s, 0.07 * s, { bevel: 0 }); }
  lens(b, x, y + h + 0.9 * s, z, 0.95 * s, true); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.2; b.beam('iron', x + Math.cos(a) * 1.9 * s, y + h + 0.9 * s, z + Math.sin(a) * 1.9 * s, x + Math.cos(a) * 1.9 * s, y + h + 5.4 * s, z + Math.sin(a) * 1.9 * s, 0.12 * s, 0.12 * s, { tint: 0.7 }); } b.lathe('roof', x, y + h + 5.4 * s, z, [[2.3 * s, -0.1], [2.35 * s, 0.1], [1.4 * s, 1.1 * s], [0.3 * s, 1.8 * s], [0.12 * s, 2.7 * s], [0.02, 3.4 * s]], 16, { tint: 0.7 });
  for (let i = 0; i < 5; i++) { const a = 1.2 + i * 1.1, q = 0.14 + i * 0.16, R = (3.3 - q * 1.35) * s; b.box('glow', x + Math.cos(a) * R, y + h * q + 1, z + Math.sin(a) * R, 0.16, 1 * s, 0.42 * s, { yaw: -a, bevel: 0, tint: rgb(0xffa050, i % 2 ? 0.9 : 0.35) }); }
}
export function buoy(b: Builder, x: number, y: number, z: number, roll = 0.3, lit = false): void { b.tilt(x, y, z, 0, b.rng.next() * 6, roll, () => { b.lathe('rust', 0, 0, 0, [[0.05, -0.3], [0.7, 0], [0.8, 0.35], [0.7, 0.7], [0.35, 0.85]], 14); for (let i = 0; i < 4; i++) { const a = i * 1.571; b.beam('rust', Math.cos(a) * 0.5, 0.7, Math.sin(a) * 0.5, Math.cos(a) * 0.16, 2.2, Math.sin(a) * 0.16, 0.06); } b.lathe('rust', 0, 1.45, 0, [[0.38, 0], [0.42, 0.05], [0.38, 0.1]], 10); lantern(b, 0, 2.15, 0, lit, 1.1, EMBER); }); b.solid(x, y + 0.6, z, 1.3, 1.6, 1.3); }
export function anchor(b: Builder, x: number, y: number, z: number, yaw: number, s = 1): void { b.tilt(x, y, z, 0, yaw, 0.35, () => { b.beam('rust', 0, 0, 0, 0, 2.6 * s, 0, 0.16 * s); b.tube('rust', [[-0.95 * s, 0.75 * s, 0], [-0.7 * s, 0.2 * s, 0], [0, -0.05 * s, 0], [0.7 * s, 0.2 * s, 0], [0.95 * s, 0.75 * s, 0]], [0.03, 0.1, 0.13, 0.1, 0.03], 6); b.beam('planks', -0.7 * s, 2.2 * s, 0.1, 0.7 * s, 2.2 * s, -0.1, 0.14 * s); b.lathe('rust', 0, 2.7 * s, 0, [[0.16 * s, -0.04], [0.21 * s, 0], [0.16 * s, 0.04]], 10, { pitch: 1.571 }); }); }
/** Heavy chain lying in an arc between two points. */
export function slack(b: Builder, ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number, r = 0.07): void { const p: P3[] = []; for (let i = 0; i <= 12; i++) { const u = i / 12; p.push([ax + (bx - ax) * u, ay + (by - ay) * u - sag * 4 * u * (1 - u), az + (bz - az) * u]); } b.tube('rust', p, r, 5, { tint: 0.7 }); }
export function hangingLamp(b: Builder, x: number, y: number, z: number, top: number, color = EMBER, live = false): void { lantern(b, x, y, z, true, 1.3, color, live ? 1.3 : 1); chain(b, x, y + 0.6, z, top, 0.05); }
