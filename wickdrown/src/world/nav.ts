import type { CollisionWorld, MovingBox } from './collision.ts';

export const CELL = 0.5;
const CLIMB = 1.45, DROP = 6;
/** Walkable height field with flow fields towards targets. */
export class Nav {
  readonly w: number; readonly h: number; readonly x0: number; readonly z0: number;
  readonly base: Float32Array; readonly y: Float32Array; readonly wall: Uint8Array;
  private world: CollisionWorld; private top: number; private q: Int32Array; private inq: Uint8Array;
  constructor(world: CollisionWorld, min: readonly [number, number], max: readonly [number, number], top: number, killY: number) {
    this.world = world; this.top = top; this.x0 = min[0]; this.z0 = min[1];
    this.w = Math.ceil((max[0] - min[0]) / CELL); this.h = Math.ceil((max[1] - min[1]) / CELL);
    const n = this.w * this.h; this.base = new Float32Array(n); this.y = new Float32Array(n); this.wall = new Uint8Array(n); this.q = new Int32Array(n + 1); this.inq = new Uint8Array(n);
    for (let k = 0; k < this.h; k++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (k + 0.5) * CELL, hit = world.ray(x, top, z, 0, -1, 0, top - killY, false);
      const y = hit && world.hit.ny > 0.6 ? top - world.hit.t : NaN;
      // Something solid above this height means that the ray began inside a wall or a pillar.
      this.base[k * this.w + i] = Number.isNaN(y) || world.ray(x, top, z, 0, 1, 0, 30, false) ? NaN : y;
    }
    this.refresh();
  }
  cell(x: number, z: number): number { const i = Math.floor((x - this.x0) / CELL), k = Math.floor((z - this.z0) / CELL); return i < 0 || k < 0 || i >= this.w || k >= this.h ? -1 : k * this.w + i; }
  cx(c: number): number { return this.x0 + ((c % this.w) + 0.5) * CELL; }
  cz(c: number): number { return this.z0 + (Math.floor(c / this.w) + 0.5) * CELL; }
  /** Applies the moving boxes to the heights and marks cells too close to a wall. */
  refresh(): void {
    this.y.set(this.base);
    for (const b of this.world.boxes) if (b.on && b.solid) this.stamp(b);
    const { w, h, y, wall } = this;
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const c = k * w + i, a = y[c] as number; let bad = Number.isNaN(a) ? 1 : 0;
      if (!bad) for (let q = 0; q < 4 && !bad; q++) { const ni = i + (q === 0 ? 1 : q === 1 ? -1 : 0), nk = k + (q === 2 ? 1 : q === 3 ? -1 : 0); if (ni < 0 || nk < 0 || ni >= w || nk >= h) { bad = 1; break; } const o = y[nk * w + ni] as number; if (Number.isNaN(o) || o - a > 1.6) bad = 2; }
      wall[c] = bad;
    }
  }
  private stamp(b: MovingBox): void {
    const top = b.ty + b.hh; if (top > this.top) return;
    const i0 = Math.max(0, Math.floor((b.tx - b.hw - this.x0) / CELL + 0.2)), i1 = Math.min(this.w - 1, Math.floor((b.tx + b.hw - this.x0) / CELL - 0.2)), k0 = Math.max(0, Math.floor((b.tz - b.hd - this.z0) / CELL + 0.2)), k1 = Math.min(this.h - 1, Math.floor((b.tz + b.hd - this.z0) / CELL - 0.2));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const c = k * this.w + i, o = this.y[c] as number; if (Number.isNaN(o) || top > o) this.y[c] = top; }
  }
  ok(x: number, z: number): boolean { const c = this.cell(x, z); return c >= 0 && this.wall[c] === 0; }
  height(x: number, z: number): number { const c = this.cell(x, z); return c < 0 ? NaN : (this.y[c] as number); }
  /** May something walk from height `from` onto this point? */
  canStep(x: number, z: number, from: number): boolean { const c = this.cell(x, z); if (c < 0 || this.wall[c]) return false; const d = (this.y[c] as number) - from; return d < CLIMB + 0.45 && d > -DROP - 0.45; } // cells hold one height each, bodies stand on slopes
  nearest(x: number, z: number, reach = 12, not: Uint16Array | null = null): number {
    const c = this.cell(x, z); if (c >= 0 && !this.wall[c] && !not) return c;
    // The top of the thing one leans against does not count: nobody gets up there.
    const own = c >= 0 ? (this.y[c] as number) : NaN; let best = -1, bd = 1e9; const n = Math.ceil(reach / CELL), ci = Math.floor((x - this.x0) / CELL), ck = Math.floor((z - this.z0) / CELL);
    for (let r = 1; r <= n && best < 0; r++) for (let k = -r; k <= r; k++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(k)) !== r) continue; const a = ci + i, b = ck + k; if (a < 0 || b < 0 || a >= this.w || b >= this.h || this.wall[b * this.w + a] || (not && not[b * this.w + a] !== 65535)) continue;
      if (!not && Math.abs((this.y[b * this.w + a] as number) - own) > CLIMB) continue; const d = i * i + k * k; if (d < bd) { bd = d; best = b * this.w + a; }
    }
    return best;
  }
  field(): Uint16Array { return new Uint16Array(this.w * this.h); }
  /** Fills `out` with walking distance (in fifths of a cell) to the target. */
  /** The walkable cell someone at this height stands on: at an edge that is the pier and not the water below it. */
  private under(x: number, y: number, z: number): number {
    let best = this.nearest(x, z), bs = 1e9; if (best >= 0) bs = Math.hypot(this.cx(best) - x, this.cz(best) - z) + 0.7 * Math.abs((this.y[best] as number) - y); if (bs < 0.9) return best;
    for (let dz = -1.25; dz <= 1.25; dz += 0.25) for (let dx = -1.25; dx <= 1.25; dx += 0.25) { const c = this.cell(x + dx, z + dz); if (c < 0 || this.wall[c]) continue; const v = Math.hypot(this.cx(c) - x, this.cz(c) - z) + 0.7 * Math.abs((this.y[c] as number) - y); if (v < bs) { bs = v; best = c; } }
    return best;
  }
  flow(out: Uint16Array, x: number, z: number, height?: number): void {
    out.fill(65535); let s = height === undefined ? this.nearest(x, z) : this.under(x, height, z); if (s < 0) return; let took = 0;
    const { w, h, y, wall, q, inq } = this, n = q.length; let head = 0, tail = 0; inq.fill(0); out[s] = 0; q[tail++] = s;
    for (;;) {
      if (head === tail) { // A pocket nobody can walk into, such as a ledge or a corner behind furniture: go for the open ground beside it as well.
        if (took > 90 || (s = this.nearest(x, z, 12, out)) < 0) return; out[s] = 5; q[tail] = s; tail = (tail + 1) % n; }
      const c = q[head] as number; head = (head + 1) % n; inq[c] = 0; took++;
      const i = c % w, k = (c / w) | 0, d = out[c] as number, yc = y[c] as number;
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        if (!di && !dk) continue; const ni = i + di, nk = k + dk; if (ni < 0 || nk < 0 || ni >= w || nk >= h) continue;
        const o = nk * w + ni; if (wall[o]) continue;
        const up = yc - (y[o] as number); if (up > CLIMB || up < -DROP) continue;
        if (di && dk && (wall[k * w + ni] || wall[nk * w + i])) continue;
        const nd = d + (di && dk ? 7 : 5) + (up > 0.7 ? 14 : 0); if (nd < (out[o] as number)) { out[o] = nd; if (!inq[o]) { inq[o] = 1; q[tail] = o; tail = (tail + 1) % n; } }
      }
    }
  }
  /** Direction to walk from x, z along the field (or against it); the result is in dirX, dirZ. */
  dirX = 0; dirZ = 0;
  steer(f: Uint16Array, x: number, z: number, away = false): boolean {
    let c = this.cell(x, z); if (c < 0) return false; if (this.wall[c]) { c = this.nearest(x, z, 4); if (c < 0) return false; }
    const start = c; const { w, h, y, wall } = this;
    for (let s = 0; s < 3; s++) {
      const i = c % w, k = (c / w) | 0; let best = c, bv = f[c] as number; if (away && bv === 65535) return false;
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        const ni = i + di, nk = k + dk; if ((!di && !dk) || ni < 0 || nk < 0 || ni >= w || nk >= h) continue; const o = nk * w + ni; if (wall[o] || (di && dk && (wall[k * w + ni] || wall[nk * w + i]))) continue;
        const up = (y[o] as number) - (y[c] as number); if (up > CLIMB || up < -DROP) continue; const fv = f[o] as number; if (fv === 65535) continue; if (away ? fv > bv : fv < bv) { bv = fv; best = o; }
      }
      if (best === c) break; c = best;
    }
    const dx = this.cx(c) - x, dz = this.cz(c) - z, l = Math.hypot(dx, dz); if (c === start && l < 0.3) { this.dirX = 0; this.dirZ = 0; return f[c] !== 65535; }
    this.dirX = dx / l; this.dirZ = dz / l; return f[start] !== 65535;
  }
  dist(f: Uint16Array, x: number, z: number): number { const c = this.nearest(x, z, 3); return c < 0 ? 1e9 : f[c] === 65535 ? 1e9 : ((f[c] as number) / 5) * CELL; }
}
