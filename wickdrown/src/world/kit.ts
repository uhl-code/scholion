/** Shared pieces of the building kit: things found in more than one region. */
import { noise2 } from '../core/math.ts';
import type { Builder, Mat } from './builder.ts';

export const WARM = 0xff9440, COLD = 0x7fa6d8, GHOST = 0x8fd0c8, BLOOD = 0xd8552c, VIOLET = 0x9a86e0;

export function barrel(b: Builder, x: number, y: number, z: number, h = 0.95, lying = false): void {
  const r = h * 0.36, prof: [number, number][] = [[0.01, 0.03], [r * 0.8, 0.03], [r * 0.84, 0], [r * 0.95, h * 0.2], [r, h * 0.5], [r * 0.95, h * 0.8], [r * 0.84, h], [r * 0.8, h - 0.04], [0.01, h - 0.04]], y0 = lying ? y + r : y, o = lying ? { roll: Math.PI / 2, yaw: b.rng.next() * 6 } : { yaw: b.rng.next() * 6 };
  b.lathe('planks', x, y0, z, prof, 11, { ...o, tint: 0.7, ridges: 11 });
  for (const k of [0.14, 0.5, 0.86]) { const q = r * (1.015 - Math.abs(k - 0.5) * 0.28); b.lathe('rust', x, y0, z, [[q, h * k - 0.025], [q + 0.012, h * k - 0.02], [q + 0.012, h * k + 0.02], [q, h * k + 0.025]], 11, { ...o, tint: 0.5 }); }
  b.solid(x, y + h / 2, z, r * 1.8, h, r * 1.8);
}
export function crate(b: Builder, x: number, y: number, z: number, s = 0.9, yaw = 0): void {
  b.at(x, y, z, yaw, () => {
    b.box('boards', 0, s / 2, 0, s * 0.94, s * 0.94, s * 0.94, { tint: 0.6, bevel: 0.01 }); const e = s / 2;
    for (const i of [-1, 1]) for (const k of [-1, 1]) { b.box('planks', i * (e - 0.04), e, k * (e - 0.04), 0.1, s, 0.1, { jit: 0.012, tint: 0.8 }); b.box('planks', 0, e + i * (e - 0.04), k * (e - 0.03), s, 0.1, 0.08, { jit: 0.012, tint: 0.8 }); b.box('planks', k * (e - 0.03), e + i * (e - 0.04), 0, 0.08, 0.1, s, { jit: 0.012, tint: 0.8 }); }
    for (const k of [-1, 1]) b.box('planks', 0, e, k * (e - 0.035), s * 1.25, 0.09, 0.05, { roll: 0.78, tint: 0.75 });
  }); b.solid(x, y + s / 2, z, s, s, s, { yaw });
}
/** Post with a hanging lantern. Lit ones give light to the baked scene. */
export function lampPost(b: Builder, x: number, y: number, z: number, yaw = 0, lit = true, h = 3.1, color = WARM, mat: Mat = 'planks'): void {
  b.at(x, y, z, yaw, () => {
    b.box(mat, 0, h / 2, 0, 0.17, h, 0.17, { jit: 0.05, roll: b.rng.range(-0.05, 0.05) }); b.beam(mat, 0, h - 0.12, 0, 0.8, h + 0.05, 0, 0.1); b.beam(mat, 0.05, h - 0.75, 0, 0.5, h - 0.08, 0, 0.07);
    b.tube('iron', [[0.72, h, 0], [0.72, h - 0.2, 0]], 0.012, 4); lantern(b, 0.72, h - 0.62, 0, lit, 1, color); b.solid(0, h / 2, 0, 0.3, h, 0.3);
  });
}
export function lantern(b: Builder, x: number, y: number, z: number, lit: boolean, s = 1, color = WARM, power = 1): void {
  const k = s; b.lathe('iron', x, y, z, [[0.02, 0], [0.13 * k, 0], [0.14 * k, 0.03 * k], [0.1 * k, 0.05 * k]], 8, { tint: 0.7 }); b.lathe('iron', x, y + 0.32 * k, z, [[0.12 * k, 0], [0.15 * k, 0.01], [0.11 * k, 0.05 * k], [0.04 * k, 0.12 * k], [0.02 * k, 0.16 * k]], 8, { tint: 0.7 });
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; b.box('iron', x + Math.cos(a) * 0.115 * k, y + 0.19 * k, z + Math.sin(a) * 0.115 * k, 0.018 * k, 0.3 * k, 0.018 * k, { bevel: 0, tint: 0.7 }); }
  if (lit) { b.lathe('glow', x, y + 0.05 * k, z, [[0.075 * k, 0], [0.095 * k, 0.12 * k], [0.08 * k, 0.26 * k]], 8, { tint: rgb(color, 2.2) }); b.lamp(x, y + 0.2 * k, z, color, 5.5 * power, 11, true, 0.25); b.flame(x, y + 0.19 * k, z, 0.55 * k, color); }
  else b.lathe('glass', x, y + 0.05 * k, z, [[0.075 * k, 0], [0.095 * k, 0.12 * k], [0.08 * k, 0.26 * k]], 8, { tint: 0.3 });
}
export function rgb(c: number, k = 1): [number, number, number] { return [(((c >> 16) & 255) / 255) ** 2.2 * k, (((c >> 8) & 255) / 255) ** 2.2 * k, ((c & 255) / 255) ** 2.2 * k]; }
export function deadTree(b: Builder, x: number, y: number, z: number, h = 6, seed = 0): void {
  const r = b.rng, grow = (px: number, py: number, pz: number, dx: number, dy: number, dz: number, l: number, rad: number, d: number): void => {
    const pts: [number, number, number][] = [[px, py, pz]], rs = [rad]; let cx = px, cy = py, cz = pz; const n = 5; for (let i = 1; i <= n; i++) { dx += r.range(-0.24, 0.24); dz += r.range(-0.24, 0.24); dy += r.range(-0.06, 0.14); const q = Math.hypot(dx, dy, dz); dx /= q; dy /= q; dz /= q; cx += dx * l / n; cy += dy * l / n; cz += dz * l / n; pts.push([cx, cy, cz]); rs.push(rad * (1 - 0.62 * i / n)); if (d > 0 && i > 1 && r.next() < 0.85) { const a = r.next() * 6.28; grow(cx, cy, cz, dx * 0.4 + Math.cos(a) * 0.8, dy * 0.5 + 0.3, dz * 0.4 + Math.sin(a) * 0.8, l * 0.56, rad * 0.45, d - 1); } } b.tube('bark', pts, rs, d > 1 ? 8 : d > 0 ? 5 : 3, { tint: 0.5 });
  }; void seed; grow(x, y - 0.2, z, r.range(-0.2, 0.2), 1, r.range(-0.2, 0.2), h, h * 0.055, 2); for (let i = 0; i < 5; i++) { const a = i * 1.26 + r.next(); b.tube('bark', [[x, y + 0.45, z], [x + Math.cos(a) * h * 0.08, y + 0.1, z + Math.sin(a) * h * 0.08], [x + Math.cos(a) * h * 0.17, y - 0.15, z + Math.sin(a) * h * 0.17]], [h * 0.035, h * 0.028, h * 0.012], 5, { tint: 0.5 }); } b.solid(x, y + 1.5, z, h * 0.1, 3, h * 0.1);
}
export function reeds(b: Builder, x: number, y: number, z: number, n = 14, r = 1.2, h = 1.3): void {
  for (let i = 0; i < n; i++) { const a = b.rng.next() * 6.28, q = Math.sqrt(b.rng.next()) * r, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, w = 0.022, t = h * b.rng.range(0.6, 1.2), lx = b.rng.range(-0.28, 0.28), lz = b.rng.range(-0.28, 0.28), c = Math.cos(a) * w, s = Math.sin(a) * w; b.quad('bark', [[px - c, y, pz - s], [px + c, y, pz + s], [px + lx * 0.4 + c * 0.8, y + t * 0.6, pz + lz * 0.4 + s * 0.8], [px + lx * 0.4 - c * 0.8, y + t * 0.6, pz + lz * 0.4 - s * 0.8]], { tint: [0.45, 0.5, 0.3] }); b.quad('bark', [[px + lx * 0.4 - c * 0.8, y + t * 0.6, pz + lz * 0.4 - s * 0.8], [px + lx * 0.4 + c * 0.8, y + t * 0.6, pz + lz * 0.4 + s * 0.8], [px + lx, y + t, pz + lz], [px + lx, y + t, pz + lz]], { tint: [0.5, 0.55, 0.34] }); }
}
export function stones(b: Builder, x: number, y: number, z: number, n: number, r: number, s = 0.3, mat: Mat = 'rubble'): void { for (let i = 0; i < n; i++) { const a = b.rng.next() * 6.28, q = Math.sqrt(b.rng.next()) * r, k = s * b.rng.range(0.4, 1.3); b.boulder(mat, x + Math.cos(a) * q, y + k * 0.15, z + Math.sin(a) * q, k, k * 0.6, k * 0.85, { tint: 0.7 }, 5); } }
export function plankWalk(b: Builder, x0: number, z0: number, x1: number, z1: number, y: number, w: number, posts = true, post = 2.2): void {
  const l = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0); b.at(x0, y, z0, yaw, () => {
    const n = Math.floor(l / 0.27); for (let i = 0; i < n; i++) if (b.rng.next() > 0.035) b.box('boards', b.rng.range(-0.05, 0.05), -0.035 + b.rng.range(-0.012, 0.012), (i + 0.5) * (l / n), w * b.rng.range(0.96, 1.05), 0.06, 0.235, { yaw: b.rng.range(-0.02, 0.02), jit: 0.012, bevel: 0.012, tint: b.rng.range(0.65, 1), bottom: false });
    for (const s of [-0.42, 0.42]) b.box('planks', s * w, -0.16, l / 2, 0.14, 0.18, l, { tint: 0.6 });
    if (posts) for (let i = 0; i <= Math.floor(l / 2.6); i++) for (const s of [-1, 1]) { const hh = post + (b.rng.next() < 0.45 ? 0.75 : 0.06), top = hh - post; b.lathe('planks', s * (w / 2 + 0.04), -post, Math.min(l - 0.1, i * 2.6 + 0.1), [[0.11, 0], [0.105, hh * 0.6], [0.095, hh], [0.01, hh + 0.03]], 7, { jit: 0.25, tint: 0.55 }); if (top > 0.4 && b.rng.next() < 0.5) b.lathe('leather', s * (w / 2 + 0.04), top - 0.25, Math.min(l - 0.1, i * 2.6 + 0.1), [[0.12, 0], [0.135, 0.03], [0.13, 0.07], [0.14, 0.1], [0.12, 0.13]], 7, { tint: [1.6, 1.3, 0.9] }); }
    b.solid(0, -0.12, l / 2, w, 0.24, l);
  });
}
/** Low-detail building for the horizon. */
export function farHouse(b: Builder, x: number, z: number, y: number, w: number, h: number, d: number, yaw: number, tower = false): void {
  b.at(x, y, z, yaw, () => { b.box('plaster', 0, h / 2, 0, w, h, d, { tint: 0.35, bevel: 0.05 }); const r = tower ? h * 1.1 : w * 0.62, o = 0.3; const A = [-w / 2 - o, h - 0.1, d / 2 + o], B = [w / 2 + o, h - 0.1, d / 2 + o], C = [w / 2 + o, h - 0.1, -d / 2 - o], D = [-w / 2 - o, h - 0.1, -d / 2 - o]; const P = tower ? [0, h + r, 0] : [0, h + r, d / 2 + o], Q = tower ? P : [0, h + r, -d / 2 - o]; b.quad('roof', [B, C, Q, P], { tint: 0.4 }); b.quad('roof', [D, A, P, Q], { tint: 0.4 }); b.quad('plaster', [A, B, P, P], { tint: 0.3 }); b.quad('plaster', [C, D, Q, Q], { tint: 0.3 }); if (!tower) b.box('rubble', w * 0.25, h + r * 0.75, 0, 0.7, r, 0.7, { tint: 0.4 }); });
}
export function chain(b: Builder, x: number, y0: number, z: number, y1: number, r = 0.06, mat: Mat = 'rust'): void { const n = Math.ceil((y1 - y0) / (r * 3.4)); for (let i = 0; i < n; i++) { const y = y0 + (i + 0.5) * ((y1 - y0) / n), yaw = i % 2 ? 1.57 : 0, h = r * 2.6; b.at(x, y, z, yaw, () => { b.box(mat, -r, 0, 0, r * 0.45, h, r * 0.45, { bevel: r * 0.15, tint: 0.6 }); b.box(mat, r, 0, 0, r * 0.45, h, r * 0.45, { bevel: r * 0.15, tint: 0.6 }); b.box(mat, 0, h / 2, 0, r * 2.2, r * 0.45, r * 0.45, { bevel: r * 0.15, tint: 0.6 }); b.box(mat, 0, -h / 2, 0, r * 2.2, r * 0.45, r * 0.45, { bevel: r * 0.15, tint: 0.6 }); }); } }
export function candles(b: Builder, x: number, y: number, z: number, n: number, r: number, lit = true, color = WARM, power = 1): void {
  for (let i = 0; i < n; i++) { const a = b.rng.next() * 6.28, q = Math.sqrt(b.rng.next()) * r, h = b.rng.range(0.08, 0.34), w = b.rng.range(0.025, 0.05), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; b.lathe('paper', px, y, pz, [[w * 1.5, 0], [w * 1.1, 0.02], [w, h * 0.8], [w * 0.92, h], [0.005, h - 0.01]], 6, { tint: [0.9, 0.78, 0.55], jit: 0.4 }); if (lit && i % 2 === 0) { b.flame(px, y + h + 0.04, pz, 0.16, color); } }
  if (lit && n > 0) b.lamp(x, y + 0.5, z, color, 2.4 * power, 8, false, 0.3);
}
/** Stand for the lamp that the player has to light. */
export function brazier(b: Builder, x: number, y: number, z: number, mat: Mat = 'iron'): void {
  b.lathe('rubble', x, y, z, [[0.85, 0], [0.82, 0.16], [0.62, 0.2], [0.6, 0.34], [0.3, 0.38]], 10, { jit: 0.12, tint: 0.8 }); b.lathe(mat, x, y + 0.34, z, [[0.13, 0], [0.09, 0.12], [0.08, 0.3], [0.15, 0.36], [0.16, 0.4], [0.32, 0.48], [0.5, 0.66], [0.56, 0.84], [0.6, 0.86], [0.56, 0.88], [0.44, 0.7], [0.02, 0.6]], 14, { tint: 0.9 });
  for (let i = 0; i < 6; i++) { const a = i * 1.047; b.beam(mat, x + Math.cos(a) * 0.54, y + 1.1, z + Math.sin(a) * 0.54, x + Math.cos(a) * 0.66, y + 1.52, z + Math.sin(a) * 0.66, 0.045); b.box(mat, x + Math.cos(a) * 0.69, y + 1.56, z + Math.sin(a) * 0.69, 0.07, 0.09, 0.07); }
  for (let i = 0; i < 7; i++) b.boulder('crag', x + b.rng.range(-0.28, 0.28), y + 1.06, z + b.rng.range(-0.28, 0.28), 0.14, 0.1, 0.14, { tint: 0.4 }, 4); b.solid(x, y + 0.55, z, 0.95, 1.1, 0.95); b.data.beacons.push(b.world(x, y, z));
}
/** Hanging pick-up lantern full of oil. */
export function oil(b: Builder, x: number, y: number, z: number): void { b.data.oils.push(b.world(x, y, z)); b.lathe('stone', x, y, z, [[0.34, 0], [0.32, 0.1], [0.22, 0.14], [0.2, 0.62], [0.28, 0.7], [0.28, 0.76], [0.01, 0.77]], 8, { jit: 0.1, tint: 0.7 }); b.solid(x, y + 0.38, z, 0.45, 0.76, 0.45); }
export const bumpy = (amp: number, f = 0.35, ox = 0): ((x: number, z: number) => number) => (x, z) => (noise2(x * f + ox + 40, z * f + 40) - 0.5) * 2 * amp + (noise2(x * f * 3.1 + ox, z * f * 3.1) - 0.5) * amp * 0.6;
/** Stairs along +z from y0 up to y1 with a smooth ramp as collision. */
export function stairs(b: Builder, mat: Mat, x: number, z0: number, z1: number, y0: number, y1: number, w: number, o: { side?: boolean; tint?: number } = {}): void {
  const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.24)), dz = (z1 - z0) / n, dy = (y1 - y0) / n; for (let i = 0; i < n; i++) b.box(mat, x + b.rng.range(-0.02, 0.02), y0 + dy * (i + 1) - 0.2 + b.rng.range(-0.015, 0.01), z0 + dz * (i + 0.5), w, 0.4, Math.abs(dz) + 0.05, { bevel: 0.04, jit: 0.035, tint: o.tint ?? 1, bottom: false });
  const s = w / 2, lo = Math.min(y0, y1) - 0.5; b.collTri(b.top, [x - s, y0, z0, x + s, y0, z0, x + s, y1, z1, x - s, y1, z1, x - s, lo, z0, x + s, lo, z0, x + s, lo, z1, x - s, lo, z1], [0, 1, 2, 0, 2, 3, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2, 3, 2, 6, 3, 6, 7]);
  if (o.side !== false) for (const k of [-1, 1]) b.quad(mat, k > 0 ? [[x + s, lo, z0], [x + s, lo, z1], [x + s, y1 - 0.02, z1], [x + s, y0 - 0.02, z0]] : [[x - s, lo, z1], [x - s, lo, z0], [x - s, y0 - 0.02, z0], [x - s, y1 - 0.02, z1]], { tint: 0.8 });
}
