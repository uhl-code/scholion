import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import { Rng } from '../core/rng.ts';
import { noise2, noise3 } from '../core/math.ts';

export type Mat = 'planks' | 'boards' | 'parquet' | 'plaster' | 'roof' | 'cobble' | 'rubble' | 'ashlar' | 'stone' | 'rock' | 'crag' | 'tiles' | 'marble'
  | 'mud' | 'iron' | 'brass' | 'rust' | 'leather' | 'cloth' | 'books' | 'bark' | 'paper' | 'glow' | 'glass';
/** Texture repeats per metre. */
export const UV_SCALE: Record<Mat, number> = {
  planks: 0.4, boards: 0.45, parquet: 0.5, plaster: 0.35, roof: 0.5, cobble: 0.36, rubble: 0.4, ashlar: 0.3, stone: 0.3, rock: 0.16, crag: 0.18, tiles: 0.28, marble: 0.3,
  mud: 0.22, iron: 0.6, brass: 0.8, rust: 0.6, leather: 1, cloth: 0.9, books: 0.6944, bark: 0.5, paper: 1, glow: 1, glass: 1,
};
export interface Bucket { mat: Mat; pos: number[]; nrm: number[]; uv: number[]; tint: number[]; idx: number[]; cx: number; cz: number }
export interface V3 { x: number; y: number; z: number }
export interface Spawn extends V3 { tag: string }
export interface Perch extends V3 { nx: number; ny: number; nz: number }
export interface Lamp extends V3 { color: number; power: number; range: number; live: boolean; flicker: number }
export interface Flame extends V3 { size: number; color: number }
export interface Shaft extends V3 { len: number; radius: number; dx: number; dz: number; color: number; power: number }
export interface DynDef { id: number; kind: string; x: number; y: number; z: number; w: number; h: number; d: number; buckets: Bucket[]; group: number; solid: boolean }
export interface WaterDef { low: number; high: number; period: number; color: number; deep: number }
export interface LevelData {
  id: string; region: number; buckets: Bucket[]; dyns: DynDef[]; collPos: number[]; collIdx: number[];
  start: V3 & { yaw: number }; spawns: Spawn[]; perches: Perch[]; beacons: V3[]; bells: V3[]; path: V3[]; oils: V3[]; lamps: Lamp[]; flames: Flame[]; shafts: Shaft[];
  exit: V3 & { yaw: number }; water: WaterDef | null; killY: number; navTop: number; min: [number, number]; max: [number, number]; center: V3; ambient: number; indoor: boolean;
  /** Where the title camera stands; the player's own place if missing. */
  view?: [number, number, number];
}
export interface Piece { yaw?: number; pitch?: number; roll?: number; bevel?: number; tint?: number | [number, number, number]; collide?: boolean; jit?: number; uv?: number; bottom?: boolean; ou?: number; ov?: number }

const CHUNK = 26;
const m1 = new Matrix4(), m2 = new Matrix4(), v = new Vector3(), n = new Vector3(), qt = new Quaternion(), eu = new Euler(), one = new Vector3(1, 1, 1);

export class Builder {
  readonly rng: Rng;
  readonly data: LevelData;
  private stack: Matrix4[] = [new Matrix4()];
  private map = new Map<string, Bucket>();
  private dyn: DynDef | null = null;
  private dynMap = new Map<string, Bucket>();
  /** Multiplies the tint of everything that follows. */
  shade = 1;

  constructor(id: string, region: number, seed: number) {
    this.rng = new Rng(seed);
    this.data = {
      id, region, buckets: [], dyns: [], collPos: [], collIdx: [], start: { x: 0, y: 0, z: 0, yaw: 0 }, spawns: [], perches: [], beacons: [], bells: [], path: [], oils: [],
      lamps: [], flames: [], shafts: [], exit: { x: 0, y: 0, z: 0, yaw: 0 }, water: null, killY: -30, navTop: 9, min: [-30, -30], max: [30, 30], center: { x: 0, y: 0, z: 0 }, ambient: 1, indoor: false,
    };
  }

  // ---- transforms
  get top(): Matrix4 { return this.stack[this.stack.length - 1] as Matrix4; }
  at(x: number, y: number, z: number, yaw: number, fn: () => void, scale = 1): void {
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, yaw, 0)), new Vector3(scale, scale, scale));
    this.stack.push(new Matrix4().multiplyMatrices(this.top, m)); fn(); this.stack.pop();
  }
  tilt(x: number, y: number, z: number, pitch: number, yaw: number, roll: number, fn: () => void): void {
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ')), one);
    this.stack.push(new Matrix4().multiplyMatrices(this.top, m)); fn(); this.stack.pop();
  }
  world(x: number, y: number, z: number): V3 { v.set(x, y, z).applyMatrix4(this.top); return { x: v.x, y: v.y, z: v.z }; }

  // ---- low level
  private bucket(mat: Mat, wx: number, wz: number): Bucket {
    const far = Math.hypot(wx, wz) > 44, C = far ? 70 : CHUNK, cx = this.dyn ? 0 : Math.floor(wx / C) + (far ? 1000 : 0), cz = this.dyn ? 0 : Math.floor(wz / C), key = `${mat}|${cx}|${cz}`, map = this.dyn ? this.dynMap : this.map;
    let b = map.get(key);
    if (!b) { b = { mat, pos: [], nrm: [], uv: [], tint: [], idx: [], cx, cz }; map.set(key, b); (this.dyn ? this.dyn.buckets : this.data.buckets).push(b); }
    return b;
  }
  private vert(b: Bucket, m: Matrix4, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, t: readonly [number, number, number]): number {
    v.set(x, y, z).applyMatrix4(m); n.set(nx, ny, nz).transformDirection(m);
    b.pos.push(v.x, v.y, v.z); b.nrm.push(n.x, n.y, n.z); b.uv.push(u, w); b.tint.push(t[0], t[1], t[2]);
    return b.pos.length / 3 - 1;
  }
  private tintOf(o: Piece, vary = 0.16): [number, number, number] {
    const k = (1 + (this.rng.next() - 0.5) * vary * 2) * this.shade, t = o.tint ?? 1;
    return typeof t === 'number' ? [k * t, k * t, k * t] : [k * t[0], k * t[1], k * t[2]];
  }
  private local(x: number, y: number, z: number, o: Piece): Matrix4 {
    m1.compose(v.set(x, y, z), qt.setFromEuler(eu.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0, 'YXZ')), one);
    return m2.multiplyMatrices(this.top, m1);
  }
  collTri(m: Matrix4, p: readonly number[], idx: readonly number[]): void {
    if (this.dyn) return;
    const c = this.data, base = c.collPos.length / 3;
    for (let i = 0; i < p.length; i += 3) { v.set(p[i] as number, p[i + 1] as number, p[i + 2] as number).applyMatrix4(m); c.collPos.push(v.x, v.y, v.z); }
    for (const i of idx) c.collIdx.push(base + i);
  }
  /** Invisible collision box, centre and size. */
  solid(x: number, y: number, z: number, w: number, h: number, d: number, o: Piece = {}): void {
    const m = this.local(x, y, z, o), a = w / 2, b = h / 2, c = d / 2;
    this.collTri(m, [-a, -b, -c, a, -b, -c, a, b, -c, -a, b, -c, -a, -b, c, a, -b, c, a, b, c, -a, b, c],
      [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]);
  }

  // ---- pieces
  /** Box with softened edges: 24 vertices whose normals bend across the bevel. x, y, z is the centre. */
  box(mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, o: Piece = {}): void {
    const m = this.local(x, y, z, o).clone(), hx = w / 2, hy = h / 2, hz = d / 2, bv = Math.min(o.bevel ?? 0.03, hx * 0.45, hy * 0.45, hz * 0.45), j = o.jit ?? 0;
    v.set(0, 0, 0).applyMatrix4(m);
    const b = this.bucket(mat, v.x, v.z), t = this.tintOf(o), s = (o.uv ?? 1) * UV_SCALE[mat], ou = this.rng.next(), ov = this.rng.next(), id: number[] = [];
    const laid = mat === 'ashlar' || mat === 'rubble', longX = laid || (w >= h && w >= d), longY = !longX && h >= d; // masonry keeps its courses level
    for (let c = 0; c < 8; c++) {
      const sx = c & 1 ? 1 : -1, sy = c & 2 ? 1 : -1, sz = c & 4 ? 1 : -1;
      const jx = j ? (this.rng.next() - 0.5) * j : 0, jy = j ? (this.rng.next() - 0.5) * j : 0, jz = j ? (this.rng.next() - 0.5) * j : 0;
      const X = sx * hx + jx, Y = sy * hy + jy, Z = sz * hz + jz, ix = X - sx * bv, iy = Y - sy * bv, iz = Z - sz * bv;
      // Grain runs along the longest side.
      const uvOf = (a: number, c2: number, along: boolean): [number, number] => (along ? [a * s + ou, c2 * s + ov] : [c2 * s + ou, a * s + ov]);
      let uv = uvOf(iz, iy, !longY); id.push(this.vert(b, m, X, iy, iz, sx, 0, 0, uv[0], uv[1], t));
      uv = uvOf(ix, iz, longX || longY); id.push(this.vert(b, m, ix, Y, iz, 0, sy, 0, uv[0], uv[1], t));
      uv = uvOf(ix, iy, !longY); id.push(this.vert(b, m, ix, iy, Z, 0, 0, sz, uv[0], uv[1], t));
    }
    const q = (a: number, c: number, e: number, f: number): void => { b.idx.push(a, c, e, a, e, f); };
    const V = (c: number, a: number): number => id[c * 3 + a] as number;
    q(V(1, 0), V(3, 0), V(7, 0), V(5, 0)); q(V(0, 0), V(4, 0), V(6, 0), V(2, 0));
    q(V(2, 1), V(6, 1), V(7, 1), V(3, 1)); if (o.bottom !== false) q(V(0, 1), V(1, 1), V(5, 1), V(4, 1));
    q(V(4, 2), V(5, 2), V(7, 2), V(6, 2)); q(V(0, 2), V(2, 2), V(3, 2), V(1, 2));
    if (bv > 0.001) {
      q(V(3, 0), V(3, 1), V(7, 1), V(7, 0)); q(V(2, 1), V(2, 0), V(6, 0), V(6, 1)); q(V(1, 1), V(1, 0), V(5, 0), V(5, 1)); q(V(0, 0), V(0, 1), V(4, 1), V(4, 0));
      q(V(5, 2), V(5, 0), V(7, 0), V(7, 2)); q(V(4, 0), V(4, 2), V(6, 2), V(6, 0)); q(V(1, 0), V(1, 2), V(3, 2), V(3, 0)); q(V(0, 2), V(0, 0), V(2, 0), V(2, 2));
      q(V(6, 2), V(7, 2), V(7, 1), V(6, 1)); q(V(4, 1), V(5, 1), V(5, 2), V(4, 2)); q(V(2, 1), V(3, 1), V(3, 2), V(2, 2)); q(V(0, 2), V(1, 2), V(1, 1), V(0, 1));
    }
    if (o.collide) this.collTri(m, [-hx, -hy, -hz, hx, -hy, -hz, hx, hy, -hz, -hx, hy, -hz, -hx, -hy, hz, hx, -hy, hz, hx, hy, hz, -hx, hy, hz],
      [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]);
  }
  /** Beam between two points. */
  beam(mat: Mat, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h = w, o: Piece = {}): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz), yaw = Math.atan2(dx, dz), pitch = -Math.asin(dy / l);
    this.box(mat, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, w, h, l, { jit: 0.03, ...o, yaw, pitch });
  }
  /** Surface over x and z with height f; holes where f returns null. Collides unless told otherwise. */
  ground(mat: Mat, x0: number, z0: number, x1: number, z1: number, step: number, f: (x: number, z: number) => number | null, o: Piece = {}): void {
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz, m = this.top.clone(), s = (o.uv ?? 1) * UV_SCALE[mat], e = 0.3;
    // Split by chunk so that culling works on large floors.
    const cell = Math.max(1, Math.round(CHUNK / step));
    for (let bz = 0; bz < nz; bz += cell) for (let bx = 0; bx < nx; bx += cell) {
      const ex = Math.min(nx, bx + cell), ez = Math.min(nz, bz + cell);
      v.set(x0 + ((bx + ex) / 2) * sx, 0, z0 + ((bz + ez) / 2) * sz).applyMatrix4(m);
      const b = this.bucket(mat, v.x, v.z), row = ex - bx + 1, ids: (number | null)[] = [], cp: number[] = [], ci: number[] = [], cid: number[] = [];
      for (let k = bz; k <= ez; k++) for (let i = bx; i <= ex; i++) {
        const x = x0 + i * sx, z = z0 + k * sz, y = f(x, z);
        if (y === null) { ids.push(null); cid.push(-1); continue; }
        const hx = (f(x + e, z) ?? y) - (f(x - e, z) ?? y), hz = (f(x, z + e) ?? y) - (f(x, z - e) ?? y), nl = 1 / Math.hypot(hx, 2 * e, hz);
        const g = 0.8 + 0.4 * noise2(x * 0.37 + 9, z * 0.37), tb = typeof o.tint === 'object' ? o.tint : [o.tint ?? 1, o.tint ?? 1, o.tint ?? 1], k2 = g * this.shade;
        ids.push(this.vert(b, m, x, y, z, -hx * nl, 2 * e * nl, -hz * nl, x * s, z * s, [k2 * (tb[0] as number), k2 * (tb[1] as number), k2 * (tb[2] as number)]));
        cid.push(cp.length / 3); cp.push(x, y, z);
      }
      for (let k = 0; k < ez - bz; k++) for (let i = 0; i < ex - bx; i++) {
        const a = k * row + i, c = a + 1, d = a + row, g = d + 1;
        if (ids[a] === null || ids[c] === null || ids[d] === null || ids[g] === null) continue;
        b.idx.push(ids[a] as number, ids[d] as number, ids[g] as number, ids[a] as number, ids[g] as number, ids[c] as number);
        ci.push(cid[a] as number, cid[d] as number, cid[g] as number, cid[a] as number, cid[g] as number, cid[c] as number);
      }
      if (o.collide !== false) this.collTri(m, cp, ci);
    }
  }
  /** Upright subdivided panel from a to b, facing the left side of the direction a to b, with a gently uneven surface. */
  panel(mat: Mat, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, o: Piece & { rough?: number; hole?: (along: number, y: number) => boolean; thick?: number; step?: number } = {}): void {
    const l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, nx = dz, nz = -dx, st = o.step ?? 1, nu = Math.max(1, Math.round(l / st)), nv = Math.max(1, Math.round((y1 - y0) / st)), m = this.top.clone(), rough = o.rough ?? 0.05, s = (o.uv ?? 1) * UV_SCALE[mat], t = this.tintOf(o, 0.05), ou = this.rng.next();
    for (let c0 = 0; c0 < nu; c0 += 16) {
      const c1 = Math.min(nu, c0 + 16), mid = ((c0 + c1) / 2 / nu) * l;
      v.set(ax + dx * mid, y0, az + dz * mid).applyMatrix4(m);
      const b = this.bucket(mat, v.x, v.z), ids: number[] = [];
      for (let k = 0; k <= nv; k++) for (let i = c0; i <= c1; i++) {
        const a = (i / nu) * l, y = y0 + (k / nv) * (y1 - y0), edge = i === 0 || i === nu || k === 0 || k === nv, r = edge ? 0 : (noise3(a * 0.9 + ou * 50, y * 0.9, ou * 90) - 0.5) * 2 * rough;
        ids.push(this.vert(b, m, ax + dx * a + nx * r, y, az + dz * a + nz * r, nx, 0, nz, a * s + ou, y * s, [t[0] * (0.88 + 0.24 * noise2(a * 0.5 + ou * 40, y * 0.5)), t[1] * (0.88 + 0.24 * noise2(a * 0.5 + ou * 40, y * 0.5)), t[2] * (0.88 + 0.24 * noise2(a * 0.5 + ou * 40, y * 0.5))]));
      }
      const row = c1 - c0 + 1;
      for (let k = 0; k < nv; k++) for (let i = 0; i < c1 - c0; i++) {
        if (o.hole?.(((c0 + i + 0.5) / nu) * l, y0 + ((k + 0.5) / nv) * (y1 - y0))) continue;
        const a = ids[k * row + i] as number, c = ids[k * row + i + 1] as number, d = ids[(k + 1) * row + i] as number, g = ids[(k + 1) * row + i + 1] as number;
        b.idx.push(a, g, c, a, d, g);
      }
    }
    if (o.collide) this.solid((ax + bx) / 2 - nx * (o.thick ?? 0.3) / 2, (y0 + y1) / 2, (az + bz) / 2 - nz * (o.thick ?? 0.3) / 2, l, y1 - y0, o.thick ?? 0.3, { yaw: Math.atan2(-dz, dx) });
  }
  /** Turned shape: profile of [radius, height] from bottom to top. */
  lathe(mat: Mat, x: number, y: number, z: number, prof: readonly (readonly [number, number])[], seg = 12, o: Piece & { sx?: number; sz?: number; ridges?: number } = {}): void {
    const m = this.local(x, y, z, o).clone(); v.set(0, 0, 0).applyMatrix4(m);
    const b = this.bucket(mat, v.x, v.z), t = this.tintOf(o), s = (o.uv ?? 1) * UV_SCALE[mat], j = o.jit ?? 0, sx = o.sx ?? 1, sz = o.sz ?? 1, rr = this.rng.next() * 50;
    const maxR = prof.reduce((a, p) => Math.max(a, p[0]), 0.01), around = Math.max(1, Math.round(maxR * Math.PI * 2 * s)) / s;
    let along = this.rng.next();
    let prev = -1;
    for (let k = 0; k < prof.length; k++) {
      const p = prof[k] as readonly [number, number], a = prof[Math.max(0, k - 1)] as readonly [number, number], c = prof[Math.min(prof.length - 1, k + 1)] as readonly [number, number];
      if (k) along += Math.hypot(p[0] - a[0], p[1] - a[1]) * s;
      const tx = c[0] - a[0], ty = c[1] - a[1], tl = Math.hypot(tx, ty) || 1, first = b.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), rd = o.ridges ? 1 - 0.09 * Math.abs(Math.sin((an * o.ridges) / 2)) : 1, r = p[0] * rd * (1 + (j ? (noise3(ca * 1.3 + rr, p[1] * 1.7, sa * 1.3) - 0.5) * j : 0));
        this.vert(b, m, ca * r * sx, p[1], sa * r * sz, (ca * ty) / tl, -tx / tl, (sa * ty) / tl, (i / seg) * around * s, along, t);
      }
      if (prev >= 0) for (let i = 0; i < seg; i++) b.idx.push(prev + i, first + i, first + i + 1, prev + i, first + i + 1, prev + i + 1);
      prev = first;
    }
    if (o.collide) { const y0 = (prof[0] as readonly number[])[1] as number, y1 = (prof[prof.length - 1] as readonly number[])[1] as number, r = maxR * 0.92; this.solid(x, y + (y0 + y1) / 2, z, r * 1.8 * sx, y1 - y0, r * 1.8 * sz, o); }
  }
  /** Tube through points with a radius each. */
  tube(mat: Mat, pts: readonly (readonly [number, number, number])[], radii: number | readonly number[], seg = 6, o: Piece = {}): void {
    const m = this.top.clone(), f = pts[0] as readonly number[]; v.set(f[0] as number, f[1] as number, f[2] as number).applyMatrix4(m);
    const b = this.bucket(mat, v.x, v.z), t = this.tintOf(o), s = (o.uv ?? 1) * UV_SCALE[mat], up = new Vector3(), d = new Vector3(), a = new Vector3(), c = new Vector3(), nn = new Vector3(); let along = 0, prev = -1;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k] as readonly [number, number, number], p0 = pts[Math.max(0, k - 1)] as readonly [number, number, number], p1 = pts[Math.min(pts.length - 1, k + 1)] as readonly [number, number, number], r = typeof radii === 'number' ? radii : (radii[k] as number);
      d.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
      up.set(0, 1, 0); if (Math.abs(d.y) > 0.92) up.set(1, 0, 0);
      a.crossVectors(up, d).normalize(); c.crossVectors(d, a);
      if (k) along += Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]) * s;
      const first = b.pos.length / 3;
      for (let i = 0; i <= seg; i++) { const an = (i / seg) * Math.PI * 2; nn.copy(a).multiplyScalar(Math.cos(an)).addScaledVector(c, Math.sin(an)); this.vert(b, m, p[0] + nn.x * r, p[1] + nn.y * r, p[2] + nn.z * r, nn.x, nn.y, nn.z, (i / seg) * Math.max(r > 0.35 ? 1 : 0, r * 6 * s), along, t); }
      if (prev >= 0) for (let i = 0; i < seg; i++) b.idx.push(prev + i, prev + i + 1, first + i + 1, prev + i, first + i + 1, first + i);
      prev = first;
    }
  }
  /** Irregular boulder. */
  boulder(mat: Mat, x: number, y: number, z: number, rx: number, ry: number, rz: number, o: Piece = {}, det = 9): void {
    const prof: [number, number][] = []; for (let i = 0; i <= det; i++) { const a = -Math.PI / 2 + (i / det) * Math.PI; prof.push([Math.max(0.01, Math.cos(a)), Math.sin(a) * ry]); }
    v.set(x, y, z).applyMatrix4(this.top); const c = v.clone(), all = this.dyn ? this.dyn.buckets : this.data.buckets, had = new Map(all.map((q) => [q, q.pos.length]));
    this.lathe(mat, x, y, z, prof, det + 3, { jit: 0.7, yaw: this.rng.next() * 6, ...o, sx: rx, sz: rz, collide: false }); if (o.collide) this.solid(x, y, z, rx * 1.5, ry * 1.6, rz * 1.5, { yaw: o.yaw ?? 0 });
    if (o.jit === 0 || mat === 'marble') return; // turned spheres and skulls stay round
    // Broken faces: planes cut the round body, chosen from its place so that the random numbers of the level stay as they are.
    let h = Math.abs(Math.sin(c.x * 12.9898 + c.y * 4.137 + c.z * 78.233)) * 43758.5453; const next = (): number => (h = (h * 16.807 + 0.371) % 1); h %= 1;
    const cuts = Array.from({ length: 9 }, () => { const u = next() * 1.7 - 0.7, a = next() * 6.283, q = Math.sqrt(1 - Math.min(1, u * u)), d: [number, number, number] = [Math.cos(a) * q, u, Math.sin(a) * q]; return { d, at: Math.hypot(d[0] * rx, d[1] * ry, d[2] * rz) * (0.62 + next() * 0.24) }; });
    for (const b of all) for (let i = had.get(b) ?? 0; i < b.pos.length; i += 3) { const p = [(b.pos[i] as number) - c.x, (b.pos[i + 1] as number) - c.y, (b.pos[i + 2] as number) - c.z] as [number, number, number]; let hit: [number, number, number] | null = null; for (const { d, at } of cuts) { const over = p[0] * d[0] + p[1] * d[1] + p[2] * d[2] - at; if (over > 0) { p[0] -= d[0] * over; p[1] -= d[1] * over; p[2] -= d[2] * over; hit = d; } } if (!hit) continue; b.pos[i] = p[0] + c.x; b.pos[i + 1] = p[1] + c.y; b.pos[i + 2] = p[2] + c.z; const n0 = [b.nrm[i] as number, b.nrm[i + 1] as number, b.nrm[i + 2] as number], w = 0.85, nx = n0[0]! * (1 - w) + hit[0] * w, ny = n0[1]! * (1 - w) + hit[1] * w, nz = n0[2]! * (1 - w) + hit[2] * w, l = Math.hypot(nx, ny, nz) || 1; b.nrm[i] = nx / l; b.nrm[i + 1] = ny / l; b.nrm[i + 2] = nz / l; }
  }
  /** Flat quad, four corners counter-clockwise seen from the front. */
  quad(mat: Mat, p: readonly [readonly number[], readonly number[], readonly number[], readonly number[]], o: Piece = {}): void {
    const m = this.top.clone(), a = p[0], e1 = [(p[1][0] as number) - (a[0] as number), (p[1][1] as number) - (a[1] as number), (p[1][2] as number) - (a[2] as number)] as const, e2 = [(p[3][0] as number) - (a[0] as number), (p[3][1] as number) - (a[1] as number), (p[3][2] as number) - (a[2] as number)] as const;
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], l = Math.hypot(nx, ny, nz) || 1, s = (o.uv ?? 1) * UV_SCALE[mat], w = Math.hypot(...e1) * s, h = Math.hypot(...e2) * s, t = this.tintOf(o, 0.05);
    v.set(a[0] as number, a[1] as number, a[2] as number).applyMatrix4(m);
    const p0 = o.ou ?? 0, q0 = o.ov ?? 0, b = this.bucket(mat, v.x, v.z), uv = [[p0, q0], [p0 + w, q0], [p0 + w, q0 + h], [p0, q0 + h]] as const, i0 = b.pos.length / 3;
    p.forEach((c, i) => this.vert(b, m, c[0] as number, c[1] as number, c[2] as number, nx / l, ny / l, nz / l, (uv[i] as readonly number[])[0] as number, (uv[i] as readonly number[])[1] as number, t));
    b.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /** Curved sheet from a function of u and v (0 to 1), with smooth normals; `flip` turns the front side. Texture runs along the sheet, or along x and y with `planar`. */
  surface(mat: Mat, nu: number, nv: number, f: (u: number, w: number) => readonly [number, number, number], o: Piece & { flip?: boolean; planar?: boolean } = {}): void {
    const m = this.top.clone(), s = (o.uv ?? 1) * UV_SCALE[mat], t = this.tintOf(o, 0.05), mid = f(0.5, 0.5), e = 0.004, k = o.flip ? -1 : 1, len = (a: readonly number[], c: readonly number[]): number => Math.hypot((a[0] as number) - (c[0] as number), (a[1] as number) - (c[1] as number), (a[2] as number) - (c[2] as number));
    v.set(mid[0], mid[1], mid[2]).applyMatrix4(m); const b = this.bucket(mat, v.x, v.z), first = b.pos.length / 3, lu = len(f(0, 0.5), mid) + len(mid, f(1, 0.5)), lv = len(f(0.5, 0), mid) + len(mid, f(0.5, 1)), ou = this.rng.next();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, w = j / nv, p = f(u, w), a = f(Math.min(1, u + e), w), c = f(Math.max(0, u - e), w), d = f(u, Math.min(1, w + e)), g = f(u, Math.max(0, w - e)), ax = a[0] - c[0], ay = a[1] - c[1], az = a[2] - c[2], bx = d[0] - g[0], by = d[1] - g[1], bz = d[2] - g[2];
      let nx = (ay * bz - az * by) * k, ny = (az * bx - ax * bz) * k, nz = (ax * by - ay * bx) * k; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const h = 0.86 + 0.28 * noise2(p[0] * 0.5 + p[2] * 0.4 + ou * 40, p[1] * 0.5 + p[2] * 0.2); this.vert(b, m, p[0], p[1], p[2], nx, ny, nz, o.planar ? p[0] * s : u * lu * s + ou, o.planar ? p[1] * s : w * lv * s, [t[0] * h, t[1] * h, t[2] * h]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = first + j * (nu + 1) + i, c = a + 1, d = a + nu + 1, g = d + 1; if ((i < nu / 2) === (j < nv / 2)) b.idx.push(a, c, g, a, g, d); else b.idx.push(a, c, d, c, g, d); }
  }
  /** Pointed or round arch made of blocks, spanning x, standing at y. */
  arch(mat: Mat, x: number, y: number, z: number, span: number, rise: number, depth: number, thick: number, yaw = 0, o: Piece = {}, blocks = 7): void {
    this.at(x, y, z, yaw, () => {
      const pt = (t: number): [number, number] => { const s = t < 0 ? -1 : 1, a = Math.abs(t); return [s * (span / 2) * Math.cos((1 - a) * Math.PI * 0.5) ** 0.85, rise * Math.sin((1 - a) * Math.PI * 0.5) ** 0.95]; };
      for (let i = -blocks; i < blocks; i++) { const a = pt(i / blocks), b = pt((i + 1) / blocks), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]); this.box(mat, mx, my, 0, l + 0.05, thick, depth, { bevel: 0.05, jit: 0.02, ...o, roll: Math.atan2(b[1] - a[1], b[0] - a[0]) }); }
    });
  }

  // ---- things that move
  /** Geometry built inside fn (in local coordinates around the centre) belongs to a movable box. */
  movable(kind: string, x: number, y: number, z: number, w: number, h: number, d: number, group: number, fn: () => void, solid = true): DynDef {
    const p = this.world(x, y, z), def: DynDef = { id: this.data.dyns.length, kind, x: p.x, y: p.y, z: p.z, w, h, d, buckets: [], group, solid };
    this.dyn = def; this.dynMap = new Map(); this.stack.push(new Matrix4()); fn(); this.stack.pop(); this.dyn = null; this.data.dyns.push(def);
    return def;
  }

  // ---- markers
  spawn(tag: string, x: number, y: number, z: number): void { this.data.spawns.push({ ...this.world(x, y, z), tag }); }
  perch(x: number, y: number, z: number, nx: number, ny: number, nz: number): void { n.set(nx, ny, nz).transformDirection(this.top); const k = { nx: n.x, ny: n.y, nz: n.z }; this.data.perches.push({ ...this.world(x, y, z), ...k }); }
  lamp(x: number, y: number, z: number, color: number, power: number, range: number, live = false, flicker = 0): void { this.data.lamps.push({ ...this.world(x, y, z), color, power, range, live, flicker }); }
  flame(x: number, y: number, z: number, size = 0.18, color = 0xffa040): void { this.data.flames.push({ ...this.world(x, y, z), size, color }); }
  shaft(x: number, y: number, z: number, len: number, radius: number, dx: number, dz: number, color: number, power = 1): void { this.data.shafts.push({ ...this.world(x, y, z), len, radius, dx, dz, color, power }); }
}
