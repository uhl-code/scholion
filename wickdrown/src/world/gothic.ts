/** Building kit of the cathedral: pointed arches, ribbed vaults, stained glass, choir furniture. */
import type { Builder, Mat } from './builder.ts';
import { candles, chain, COLD, rgb, VIOLET, WARM } from './kit.ts';

/** Half width of a pointed arch of width w at height y above its spring. */
const lancetHalf = (w: number, y: number): number => Math.max(0, Math.sqrt(Math.max(0, w * w - y * y)) - w / 2);
export const archRise = (w: number): number => w * 0.866;
const GLASS = [0x2a49c8, 0x3a2f9c, 0x8a1f3c, 0x2f7f86, 0xc99a3a, 0x5a3ab0, 0x1c3f9a] as const;

/** Clustered pillar. Its foot blocks movement and shots. */
export function pillar(b: Builder, x: number, y: number, z: number, h: number, r = 0.62, mat: Mat = 'stone', shafts = 6): void {
  b.box(mat, x, y + 0.2, z, r * 3, 0.42, r * 3, { bevel: 0.08, yaw: Math.PI / 4, tint: 0.85 });
  b.lathe(mat, x, y, z, [[r * 1.45, 0.3], [r * 1.5, 0.5], [r * 1.22, 0.62], [r * 1.3, 0.76], [r * 1.02, 0.9], [r, 1.2], [r * 0.98, h * 0.4], [r * 0.97, h * 0.7], [r, h - 0.95], [r * 1.12, h - 0.85], [r * 1.02, h - 0.76], [r * 1.25, h - 0.42], [r * 1.62, h - 0.16], [r * 1.66, h]], 12, { tint: 0.95 });
  for (let i = 0; i < shafts; i++) { const a = (i / shafts) * 6.283 + 0.26; b.tube(mat, [[x + Math.cos(a) * r * 1.02, y + 0.7, z + Math.sin(a) * r * 1.02], [x + Math.cos(a) * r, y + h * 0.5, z + Math.sin(a) * r], [x + Math.cos(a) * r * 1.02, y + h - 0.7, z + Math.sin(a) * r * 1.02]], r * 0.17, 5, { tint: 0.9 }); }
  b.solid(x, y + h / 2, z, r * 1.9, h, r * 1.9); b.solid(x, y + h / 2, z, r * 1.9, h, r * 1.9, { yaw: Math.PI / 4 });
}
/** Broken pillar with its fallen drums. */
export function stump(b: Builder, x: number, y: number, z: number, h: number, r = 0.62, mat: Mat = 'stone'): void {
  b.box(mat, x, y + 0.2, z, r * 3, 0.42, r * 3, { bevel: 0.08, yaw: Math.PI / 4, tint: 0.85 }); b.lathe(mat, x, y, z, [[r * 1.45, 0.3], [r * 1.5, 0.5], [r * 1.22, 0.62], [r * 1.02, 0.9], [r, h * 0.6], [r * 0.99, h], [r * 0.7, h + 0.16], [r * 0.3, h - 0.05], [0.01, h + 0.05]], 12, { jit: 0.09 }); b.solid(x, y + h / 2, z, r * 1.9, h, r * 1.9);
}
export function drum(b: Builder, x: number, y: number, z: number, yaw: number, l = 1.5, r = 0.6, mat: Mat = 'stone'): void { b.at(x, y + r * 0.9, z, yaw, () => { b.lathe(mat, 0, 0, 0, [[0.01, -l / 2], [r * 0.9, -l / 2], [r, -l / 2 + 0.06], [r, l / 2 - 0.06], [r * 0.88, l / 2], [0.01, l / 2 - 0.05]], 12, { roll: Math.PI / 2, jit: 0.07 }); b.solid(0, 0, 0, l, r * 1.7, r * 1.7); }); }
/** Rib vault over one bay, centre x, z, with its spring at y. */
export function vault(b: Builder, x: number, y: number, z: number, w: number, d: number, rise: number, o: { mat?: Mat; web?: Mat; ribs?: number; n?: number; tint?: number; broken?: boolean } = {}): void {
  const A = (t: number): number => { const q = (Math.min(1, Math.abs(t)) + 0.32) / 1.32; return Math.sqrt(Math.max(0, 1 - q * q)) / Math.sqrt(1 - (0.32 / 1.32) ** 2); }, H = (u: number, v: number): number => rise * Math.max(A(u), A(v)), n = o.n ?? 10, mat = o.mat ?? 'stone', rr = o.ribs ?? 0.12;
  b.at(x, y, z, 0, () => {
    if (!o.broken) b.surface(o.web ?? 'ashlar', n, n, (u, v) => [(u - 0.5) * w, H(u * 2 - 1, v * 2 - 1) + 0.06, (v - 0.5) * d], { tint: o.tint ?? 0.8 });
    const rib = (f: (t: number) => [number, number, number], r: number, from = 0, to = 1): void => { const pts: [number, number, number][] = []; for (let i = 0; i <= 9; i++) pts.push(f(from + (to - from) * (i / 9))); b.tube(mat, pts, r, 5, { tint: 0.95 }); };
    const cut = o.broken ? 0.3 : 1;
    rib((t) => [(t - 0.5) * w, H(t * 2 - 1, t * 2 - 1), (t - 0.5) * d], rr, 0, cut); rib((t) => [(t - 0.5) * w, H(t * 2 - 1, 1 - t * 2), (0.5 - t) * d], rr, o.broken ? 0.68 : 0, 1);
    if (o.broken) { rib((t) => [(0.5 - t) * w, H(1 - t * 2, 1 - t * 2), (0.5 - t) * d], rr, 0, 0.22); }
    for (const s of [-1, 1]) { rib((t) => [(t - 0.5) * w, H(t * 2 - 1, 1), (s * d) / 2], rr * 1.35); rib((t) => [(s * w) / 2, H(1, t * 2 - 1), (t - 0.5) * d], rr * 1.35); }
    if (!o.broken) b.lathe('brass', 0, rise - 0.12, 0, [[0.02, -0.12], [0.2, -0.06], [0.34, 0], [0.36, 0.08], [0.1, 0.12]], 10, { tint: 0.6 });
  });
}
/** Leaded glass that fills a pointed opening, front towards +z. `k` is its brightness, `gone` the share of broken panes. */
export function glass(b: Builder, x: number, y: number, z: number, w: number, h: number, k = 0.5, gone = 0.1, warm = false): void {
  const rise = archRise(w), spring = h - rise, cols = w > 2 ? 6 : 4, rows = Math.round(h / (w / cols) * 0.72), r = b.rng; const half = (q: number): number => (q <= spring ? w / 2 : lancetHalf(w, q - spring));
  const main = r.int(GLASS.length), second = (main + 1 + r.int(3)) % GLASS.length;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (r.next() < gone) continue; const y0 = (j / rows) * h + 0.015, y1 = ((j + 1) / rows) * h - 0.015, a0 = half(y0), a1 = half(y1), u0 = (i / cols) * 2 - 1, u1 = ((i + 1) / cols) * 2 - 1, g = 0.012; if (a0 < 0.05) continue;
    // A figure in lighter glass stands in the middle, framed by a dark border.
    const mid = Math.abs((u0 + u1) / 2), v = j / rows, fig = mid < 0.45 && v > 0.14 && v < 0.74, halo = mid < 0.6 && v >= 0.62 && v < 0.78; const c = warm ? 0xd98a3a : halo ? 0xe0b050 : fig ? (r.next() < 0.5 ? 0xb9c8e8 : 0x7f9fe0) : (i + j) % 3 === 0 ? (GLASS[second] as number) : (GLASS[main] as number), p = k * r.range(0.6, 1.25) * (halo ? 1.5 : fig ? 1.1 : 0.8);
    b.quad('glow', [[x + u0 * a0 + g, y + y0, z], [x + u1 * a0 - g, y + y0, z], [x + u1 * a1 - g, y + y1, z], [x + u0 * a1 + g, y + y1, z]], { tint: rgb(c, p) });
  }
  for (const u of w > 2 ? [-0.34, 0.34] : [0]) b.tube('stone', [[x + u * w * 0.5, y, z + 0.05], [x + u * w * 0.5, y + spring + rise * 0.55, z + 0.05]], 0.06, 5, { tint: 0.7 }); for (let q = 1; q < 4; q++) b.box('iron', x, y + (spring * q) / 4, z + 0.05, w, 0.05, 0.05, { bevel: 0, tint: 0.5 });
}
const POOL = [0x5468e8, 0x7a55d8, 0xb04a70, 0x4f8fc0] as const;
export interface BayOpts { h: number; win?: number; sill?: number; top?: number; k?: number; mat?: Mat; gone?: number; solid?: boolean; depth?: number; tint?: number; open?: boolean }
/** One bay of outer wall, w wide, front towards +z, with a tall pointed window. */
export function bay(b: Builder, x: number, y: number, z: number, yaw: number, w: number, o: BayOpts): void {
  const mat = o.mat ?? 'ashlar', H = o.h, ww = o.win ?? 2.4, sill = o.sill ?? 2.6, top = o.top ?? H - 1.6, rise = archRise(ww), spring = top - rise, D = o.depth ?? 0.55, t = o.tint ?? 0.85;
  b.at(x, y, z, yaw, () => {
    const flat = (x0: number, x1: number, y0: number, y1: number): void => { if (x1 - x0 > 0.02 && y1 - y0 > 0.02) b.surface(mat, Math.max(1, Math.round((x1 - x0) / 1.3)), Math.max(1, Math.round((y1 - y0) / 1.3)), (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, 0], { planar: true, tint: t }); };
    flat(-w / 2, w / 2, 0, sill); flat(-w / 2, -ww / 2, sill, H); flat(ww / 2, w / 2, sill, H);
    for (const s of [-1, 1]) b.surface(mat, 6, 3, (u, v) => { const q = rise * (s > 0 ? 1 - u : u), px = s * lancetHalf(ww, q), y0 = spring + q; return [px, y0 + (H - y0) * v, 0]; }, { planar: true, tint: t });
    // Reveal and moulding of the opening.
    for (const s of [-1, 1]) { b.surface('stone', 1, 5, (u, v) => [s * ww / 2, sill + (spring - sill) * v, -D * u], { flip: s > 0, tint: 0.9 }); b.surface('stone', 1, 6, (u, v) => [s * lancetHalf(ww, rise * v), spring + rise * v, -D * u], { flip: s > 0, tint: 0.9 });
      b.tube('stone', [[s * (ww / 2 + 0.06), sill, 0.05], [s * (ww / 2 + 0.06), spring, 0.05], ...[0.25, 0.5, 0.75, 0.93, 1].map((q): [number, number, number] => [s * (lancetHalf(ww, rise * q) + 0.05), spring + rise * q + 0.04, 0.05])], 0.1, 6); }
    b.box('stone', 0, sill - 0.08, 0.02, ww + 0.5, 0.2, 0.5, { bevel: 0.05 }); if (!o.open) glass(b, 0, sill, -D * 0.72, ww, top - sill, o.k ?? 0.5, o.gone ?? 0.08);
    b.box('stone', 0, 0.35, 0.08, w, 0.7, 0.24, { bevel: 0.08, tint: 0.85 }); b.box('stone', 0, sill - 0.5, 0.04, w, 0.16, 0.18, { bevel: 0.05 });
    if (o.open) { // A ruin: seen from the side and from behind, so it needs thickness and a broken crown.
      b.box(mat, -(w / 2 + ww / 2) / 2, H / 2, -0.42, w / 2 - ww / 2, H, 0.8, { bevel: 0.02, tint: t }); b.box(mat, (w / 2 + ww / 2) / 2, H / 2, -0.42, w / 2 - ww / 2, H, 0.8, { bevel: 0.02, tint: t }); b.box(mat, 0, (H + top) / 2 + 0.1, -0.42, ww, H - top - 0.2, 0.8, { bevel: 0.02, tint: t });
      for (let u = -w / 2; u < w / 2 - 0.2; u += 0.62) { const c = Math.floor(b.rng.next() * 3.4); for (let q = 0; q < c; q++) b.box('stone', u + 0.31, H + 0.2 + q * 0.38, -0.36, 0.6, 0.39, 0.82, { jit: 0.09, bevel: 0.05, tint: 0.9 }); }
    }
    if (o.solid !== false) b.solid(0, H / 2, -0.4, w, H, 0.9);
    // The window throws its colour into the room.
    if (!o.open && (o.k ?? 0.5) > 0.35) { b.lamp(0, sill + 0.6, 2.2, b.rng.pick(POOL), 3.6 * ((o.k ?? 0.5) / 0.5), 8.5); }
  });
}
/** Row of pointed arches between pillars along x with the wall above them; both faces are built. */
export function arcade(b: Builder, x: number, y: number, z: number, yaw: number, span: number, spring: number, H: number, thick = 0.8, mat: Mat = 'ashlar', cler = 0): void {
  b.at(x, y, z, yaw, () => {
    const ww = span - 1.1, k = 1, rise = archRise(ww) * k; for (const f of [1, -1]) {
      const zz = (f * thick) / 2; for (const s of [-1, 1]) b.surface(mat, 6, cler ? 6 : 4, (u, v) => { const q = rise * (s > 0 ? 1 - u : u), px = s * lancetHalf(ww, q), y0 = spring + q; return [px, y0 + (H - y0) * v, zz]; }, { planar: true, flip: f < 0, tint: 0.85 });
      for (const s of [-1, 1]) { const a = s > 0 ? ww / 2 : -span / 2, c = s > 0 ? span / 2 : -ww / 2; b.surface(mat, 1, 5, (u, v) => [a + (c - a) * u, spring + (H - spring) * v, zz], { planar: true, flip: f < 0, tint: 0.85 }); b.tube('stone', [0, 0.2, 0.4, 0.6, 0.8, 0.94, 1].map((q): [number, number, number] => [s * (lancetHalf(ww, rise * q) + 0.02), spring + rise * q, zz * 1.02]), 0.13, 6); }
      if (cler) for (const s of [-1, 1]) { b.surface('iron', 1, 1, (u, v) => [s * 1.05 - 0.55 + 1.1 * u, H - cler + (cler - 1) * v, zz * 1.02], { flip: f < 0, tint: 0.12 }); b.tube('stone', [[s * 1.05 - 0.6, H - cler, zz], [s * 1.05 - 0.6, H - 1.6, zz], [s * 1.05, H - 0.9, zz], [s * 1.05 + 0.6, H - 1.6, zz], [s * 1.05 + 0.6, H - cler, zz]], 0.08, 5); }
    }
    for (const s of [-1, 1]) b.surface('stone', 1, 7, (u, v) => [s * lancetHalf(ww, rise * v), spring + rise * v, thick * (u - 0.5)], { flip: s < 0, tint: 0.75 });
  });
}
/** Broken end of a wall: courses of blocks that stick out unevenly along +x. */
export function ragged(b: Builder, x: number, y0: number, y1: number, z: number, yaw: number, thick = 0.85, out = 1.5): void { b.at(x, 0, z, yaw, () => { for (let y = y0; y < y1; y += 0.42) { let u = 0; const l = out * b.rng.range(0.15, 1) * (1 - 0.55 * ((y - y0) / (y1 - y0))); while (u < l) { const w = Math.min(b.rng.range(0.4, 0.8), l - u + 0.15); b.box('stone', u + w / 2 - 0.1, y + 0.21, b.rng.range(-0.04, 0.04), w, 0.41, thick * b.rng.range(0.8, 1.02), { jit: 0.06, bevel: 0.05, tint: b.rng.range(0.7, 1) }); u += w; } } }); }
/** Great round window, front towards +z. */
export function rose(b: Builder, x: number, y: number, z: number, yaw: number, R: number, k = 0.8, gone = 0.12): void {
  b.at(x, y, z, yaw, () => {
    const r = b.rng, n = 16, ring = (r0: number, r1: number, m: number, c: (i: number) => number, off = 0): void => { for (let i = 0; i < m; i++) { if (r.next() < gone) continue; const a = ((i + off + 0.07) / m) * 6.283, e = ((i + off + 0.93) / m) * 6.283, p = (q: number, t: number): number[] => [Math.cos(t) * q, Math.sin(t) * q, 0]; b.quad('glow', [p(r0, a), p(r1 * 0.985, a), p(r1 * 0.985, e), p(r0, e)], { tint: rgb(c(i), k * r.range(0.65, 1.3)) }); } };
    ring(0.12 * R, 0.3 * R, 8, (i) => (i % 2 ? 0xe0a848 : 0xd8c8f0), 0.5); ring(0.33 * R, 0.52 * R, n, (i) => (i % 2 ? 0x3a4fd0 : 0x7a2a5a)); ring(0.55 * R, 0.8 * R, n, (i) => (i % 2 ? 0x6a4ac8 : 0x2a6fa8), 0.5); ring(0.83 * R, 0.95 * R, 32, (i) => (i % 4 === 0 ? 0xc84a3a : 0x2a3a9a));
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 6.283; b.tube('stone', [[Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, 0.06], [Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8, 0.06]], 0.028 * R, 5); const c = (i / n) * 6.283; b.lathe('stone', Math.cos(c) * R * 0.8, Math.sin(c) * R * 0.8, 0.06, [[0.13 * R, -0.05], [0.16 * R, 0], [0.13 * R, 0.05]], 9, { pitch: 1.571 }); }
    for (const [q, w] of [[0.31, 0.03], [0.535, 0.03], [0.815, 0.03], [1, 0.07]] as const) { const pts: [number, number, number][] = []; for (let i = 0; i <= 32; i++) { const a = (i / 32) * 6.283; pts.push([Math.cos(a) * R * q, Math.sin(a) * R * q, 0.05]); } b.tube('stone', pts, w * R, 6); }
  });
}
/** Wall with a round hole for the rose, front towards +z. */
export function roseWall(b: Builder, x: number, y: number, z: number, yaw: number, w: number, H: number, cy: number, R: number, mat: Mat = 'ashlar'): void {
  b.at(x, y, z, yaw, () => { for (let q = 0; q < 8; q++) b.surface(mat, 5, 6, (u, v) => { const a = ((q + u) / 8) * 6.283, c = Math.cos(a), s = Math.sin(a), k = Math.min(w / 2 / Math.max(1e-4, Math.abs(c)), (s > 0 ? H - cy : cy) / Math.max(1e-4, Math.abs(s))); const d = R + (k - R) * v; return [c * d, cy + s * d, 0]; }, { planar: true, flip: true, tint: 0.8 }); b.solid(0, H / 2, -0.4, w, H, 0.8); });
}
export function pew(b: Builder, x: number, y: number, z: number, yaw: number, w = 3.6, fallen = false): void {
  const go = (): void => { b.box('planks', 0, 0.46, 0, w, 0.07, 0.46, { tint: 0.55 }); b.box('boards', 0, 0.78, -0.24, w, 0.62, 0.06, { tint: 0.5, pitch: -0.1 }); b.box('planks', 0, 1.12, -0.28, w + 0.05, 0.08, 0.12, { tint: 0.6 }); for (const s of [-1, 1]) { b.box('planks', s * (w / 2), 0.55, -0.03, 0.09, 1.1, 0.58, { tint: 0.55, bevel: 0.03 }); b.lathe('planks', s * (w / 2), 1.1, -0.16, [[0.03, 0], [0.09, 0.06], [0.05, 0.13], [0.01, 0.2]], 6, { tint: 0.6 }); } };
  if (fallen) b.tilt(x, y + 0.26, z, -1.45, yaw, b.rng.range(-0.1, 0.1), go); else b.at(x, y, z, yaw, go); b.solid(x, y + (fallen ? 0.35 : 0.5), z, w, fallen ? 0.7 : 1, 0.6, { yaw });
}
/** Hooded saint that holds a lamp; one in three still burns. */
export function saint(b: Builder, x: number, y: number, z: number, yaw: number, h = 2.7, lit = false, plinth = 0.9): void {
  b.at(x, y, z, yaw, () => {
    b.box('stone', 0, plinth / 2, 0, 1.05, plinth, 1.05, { bevel: 0.08, tint: 0.85 }); b.box('stone', 0, plinth - 0.06, 0, 1.2, 0.14, 1.2, { bevel: 0.04 }); const k = h / 2.7;
    b.lathe('marble', 0, plinth, 0, [[0.44 * k, 0], [0.47 * k, 0.1 * k], [0.36 * k, 0.8 * k], [0.31 * k, 1.35 * k], [0.4 * k, 1.75 * k], [0.36 * k, 1.98 * k], [0.2 * k, 2.12 * k], [0.24 * k, 2.3 * k], [0.25 * k, 2.45 * k], [0.16 * k, 2.63 * k], [0.02, 2.72 * k]], 14, { ridges: 13, sz: 0.78, tint: 0.95 });
    b.lathe('iron', 0, plinth + 2.32 * k, 0.12 * k, [[0.01, -0.13 * k], [0.13 * k, -0.06 * k], [0.14 * k, 0.05 * k], [0.02, 0.17 * k]], 8, { tint: 0.1, sz: 0.8 });
    for (const s of [-1, 1]) b.tube('marble', [[s * 0.36 * k, plinth + 1.8 * k, 0], [s * 0.42 * k, plinth + 1.42 * k, 0.16 * k], [s * 0.1 * k, plinth + 1.36 * k, 0.4 * k]], [0.13 * k, 0.12 * k, 0.07 * k], 7);
    b.lathe('brass', 0, plinth + 1.28 * k, 0.42 * k, [[0.02, 0], [0.13 * k, 0.05 * k], [0.15 * k, 0.12 * k], [0.12 * k, 0.12 * k], [0.02, 0.06 * k]], 9, { tint: 0.7 }); if (lit) { b.flame(0, plinth + 1.44 * k, 0.42 * k, 0.4, WARM); b.lamp(0, plinth + 1.7 * k, 0.75, WARM, 4.2, 10, true, 0.25); }
  }); b.solid(x, y + (plinth + h) / 2, z, 1.05, plinth + h, 1.05, { yaw });
}
/** Ring of candles on chains. */
export function chandelier(b: Builder, x: number, y: number, z: number, top: number, R = 1.3, n = 10, color = WARM, power = 1): void {
  const pts: [number, number, number][] = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.283; pts.push([x + Math.cos(a) * R, y, z + Math.sin(a) * R]); } b.tube('iron', pts, 0.05, 5, { tint: 0.7 }); for (let i = 0; i < 3; i++) { const a = i * 2.094; b.beam('iron', x + Math.cos(a) * R, y, z + Math.sin(a) * R, x, y + R * 1.2, z, 0.035); }
  chain(b, x, y + R * 1.2, z, top, 0.09, 'iron'); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R; b.lathe('iron', px, y, pz, [[0.03, 0], [0.09, 0.06], [0.09, 0.08]], 6, { tint: 0.6 }); b.lathe('paper', px, y + 0.07, pz, [[0.035, 0], [0.032, 0.2], [0.005, 0.2]], 5, { tint: [0.9, 0.78, 0.55] }); if (i % 3 !== 1) b.flame(px, y + 0.3, pz, 0.24, color); } b.lamp(x, y + 0.3, z, color, 8 * power, 14, true, 0.18);
}
export function candelabra(b: Builder, x: number, y: number, z: number, h = 1.7, lit = true, color = WARM, live = false): void {
  b.lathe('brass', x, y, z, [[0.3, 0], [0.3, 0.05], [0.1, 0.12], [0.05, 0.3], [0.08, h * 0.45], [0.04, h * 0.5], [0.04, h * 0.85], [0.1, h * 0.9]], 9, { tint: 0.6 }); for (let i = 0; i < 5; i++) { const u = (i - 2) * 0.19, q = Math.abs(i - 2); b.tube('brass', [[x, y + h * 0.82, z], [x + u * 0.7, y + h * 0.78, z], [x + u, y + h * (0.9 + 0.03 * (2 - q)), z]], 0.02, 4, { tint: 0.6 }); const t = y + h * (0.9 + 0.03 * (2 - q)); b.lathe('paper', x + u, t, z, [[0.03, 0], [0.028, 0.17], [0.005, 0.17]], 5, { tint: [0.9, 0.78, 0.55] }); if (lit) b.flame(x + u, t + 0.22, z, 0.2, color); } if (lit) b.lamp(x, y + h + 0.3, z, color, 4, 9.5, live, 0.25); b.solid(x, y + h / 2, z, 0.4, h, 0.4);
}
/** Choir stall with canopies, seats along x, front towards +z. */
export function stalls(b: Builder, x: number, y: number, z: number, yaw: number, n: number, solid = true): void {
  const w = 0.92; b.at(x, y, z, yaw, () => { for (let i = 0; i <= n; i++) { const u = (i - n / 2) * w; b.box('planks', u, 1.4, -0.35, 0.09, 2.8, 0.3, { tint: 0.5 }); b.box('planks', u, 0.55, 0, 0.08, 1.1, 0.75, { tint: 0.55 }); b.lathe('planks', u, 2.8, -0.2, [[0.07, 0], [0.09, 0.1], [0.03, 0.3], [0.05, 0.4], [0.005, 0.75]], 6, { tint: 0.55 }); if (i < n) { const c = u + w / 2; b.box('boards', c, 1.35, -0.46, w, 2.7, 0.06, { tint: 0.45 }); b.box('planks', c, 0.5, -0.05, w - 0.08, 0.07, 0.55, { tint: 0.6, roll: b.rng.next() < 0.2 ? 0.2 : 0 }); for (const s of [-1, 1]) b.beam('planks', c + (s * w) / 2, 2.35, -0.18, c, 2.95, -0.18, 0.08, 0.08, { tint: 0.6 }); b.box('boards', c, 2.72, -0.3, w, 0.06, 0.35, { tint: 0.4 }); } } b.box('planks', 0, 0.09, 0.1, n * w + 0.3, 0.18, 1.2, { tint: 0.45 }); if (solid) b.solid(0, 1.4, -0.1, n * w, 2.8, 0.9); });
}
/** Organ front: rows of pipes in a carved case. */
export function organ(b: Builder, x: number, y: number, z: number, yaw: number, w = 7, h = 7): void {
  b.at(x, y, z, yaw, () => { b.box('planks', 0, 1.1, 0, w, 2.2, 1.3, { tint: 0.45, bevel: 0.06 }); for (let i = 0; i < 5; i++) b.box('boards', -w / 2 + (i + 0.5) * (w / 5), 1.1, 0.67, w / 5 - 0.25, 1.7, 0.06, { tint: 0.6 }); b.box('planks', 0, 2.25, 0.05, w + 0.3, 0.18, 1.6, { tint: 0.6 }); const n = Math.round(w / 0.27); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, t = Math.abs(u * 2 - 1), sec = Math.abs(((u * 5) % 1) - 0.5) * 2, l = (h - 2.6) * (0.55 + 0.25 * (t < 0.2 || t > 0.8 ? 1 : 0.35) + 0.2 * (1 - sec)), r = 0.105; b.lathe(i % 7 === 3 ? 'rust' : 'iron', (u - 0.5) * w * 0.98, 2.35, 0.25, [[0.02, 0], [r, 0.32], [r, 0.62], [r * 0.8, 0.64], [r * 0.8, 0.72], [r, 0.76], [r, l], [r * 0.6, l]], 8, { tint: 1.5 }); } for (const s of [-1, 1]) { b.box('planks', s * (w / 2), h / 2, 0, 0.4, h, 1, { tint: 0.5, bevel: 0.06 }); b.lathe('planks', s * (w / 2), h, 0, [[0.26, 0], [0.3, 0.12], [0.08, 0.4], [0.16, 0.6], [0.01, 1.4]], 8, { tint: 0.55 }); } b.solid(0, h / 2, 0, w, h, 1.4); });
}
/** Stone tomb with a lying figure. */
export function tomb(b: Builder, x: number, y: number, z: number, yaw: number, open = false): void {
  b.at(x, y, z, yaw, () => { b.box('stone', 0, 0.42, 0, 1.15, 0.84, 2.3, { bevel: 0.06, tint: 0.8 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box('stone', s * 0.58, 0.42, -0.84 + i * 0.56, 0.07, 0.62, 0.36, { bevel: 0.03, tint: 0.95 }); b.tilt(open ? 0.5 : 0, open ? 0.86 : 0.92, 0, 0, open ? 0.25 : 0, open ? -0.12 : 0, () => { b.box('stone', 0, 0, 0, 1.3, 0.17, 2.45, { bevel: 0.05 }); if (!open) { b.lathe('marble', 0, 0.12, -0.9, [[0.2, 0], [0.25, 0.4], [0.21, 1.1], [0.16, 1.75], [0.01, 1.85]], 10, { pitch: 1.571, sz: 0.62, ridges: 9 }); b.boulder('marble', 0, 0.25, -0.98, 0.17, 0.16, 0.18, {}, 6); } }); }); b.solid(x, y + 0.5, z, 1.25, 1, 2.4, { yaw });
}
/** Wooden frame that carries a bell; the bell itself hangs at `y + h - 0.9`. */
export function belfry(b: Builder, x: number, y: number, z: number, yaw: number, h = 5.2, w = 3.4, mat: Mat = 'planks'): void {
  b.at(x, y, z, yaw, () => { for (const s of [-1, 1]) { for (const q of [-1, 1]) b.beam(mat, (s * w) / 2 + s * 0.35, 0, q * 0.95, (s * w) / 2, h, q * 0.16, 0.2, 0.2, { tint: 0.55 }); b.beam(mat, (s * w) / 2 + s * 0.2, h * 0.36, -0.62, (s * w) / 2 + s * 0.2, h * 0.36, 0.62, 0.15, 0.15, { tint: 0.6 }); b.beam(mat, (s * w) / 2, h * 0.68, 0, s * w * 0.24, h - 0.1, 0, 0.14, 0.14, { tint: 0.6 }); b.solid((s * w) / 2 + s * 0.2, h * 0.45, 0, 0.4, h * 0.9, 1.5); } b.box(mat, 0, h, 0, w + 1, 0.3, 0.34, { tint: 0.6 }); b.data.bells.push(b.world(0, h - 0.35, 0)); });
}
/** Heap of fallen masonry that can be climbed; the caller shapes the ground, this adds the blocks. */
export function masonry(b: Builder, x: number, y: (x: number, z: number) => number, z: number, r: number, n: number, mat: Mat = 'stone', big = 1): void { for (let i = 0; i < n; i++) { const a = b.rng.next() * 6.283, q = Math.sqrt(b.rng.next()) * r, s = b.rng.range(0.3, 0.85) * big, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; b.box(b.rng.next() < 0.5 ? mat : 'ashlar', px, y(px, pz) + s * 0.12, pz, s * b.rng.range(0.9, 1.5), s * 0.6, s, { yaw: b.rng.next() * 6, pitch: b.rng.range(-0.35, 0.35), roll: b.rng.range(-0.35, 0.35), jit: 0.12, bevel: 0.06, tint: 0.85 }); } }
/** Banner of torn cloth. */
export function banner(b: Builder, x: number, y: number, z: number, yaw: number, w = 1.1, h = 3.4, c: [number, number, number] = [0.5, 0.18, 0.22]): void { b.at(x, y, z, yaw, () => { b.box('iron', 0, 0, 0, w + 0.3, 0.05, 0.05, { bevel: 0, tint: 0.6 }); for (const f of [false, true]) b.surface('leather', 5, 7, (u, v) => { const torn = v > 0.99 ? 0.25 * Math.sin(u * 17) * Math.sin(u * 7 + 1) : 0; return [(u - 0.5) * w, -v * h * (1 + torn), 0.05 + 0.09 * Math.sin(u * 9 + v * 3) * v + (f ? -0.012 : 0)]; }, { flip: !f, tint: c }); }); }
/** Shrine with candles that marks a holy lamp in the crypt. */
export function shrine(b: Builder, x: number, y: number, z: number, yaw: number): void { b.at(x, y, z, yaw, () => { b.box('stone', 0, 0.35, 0, 1.7, 0.7, 0.9, { bevel: 0.08 }); b.box('stone', 0, 1.7, -0.36, 1.9, 2.4, 0.24, { bevel: 0.06, tint: 0.8 }); b.arch('stone', 0, 1.5, -0.2, 1.5, 1.3, 0.3, 0.16, 0, {}, 5); candles(b, 0, 0.7, 0.1, 9, 0.5, false); }); b.solid(x, y + 1.2, z, 1.7, 2.4, 0.9, { yaw }); }
export { COLD, VIOLET, WARM };
