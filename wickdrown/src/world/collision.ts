import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Line3, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { DynDef } from './builder.ts';

/** Axis-aligned box that can move; x, y, z is its centre. */
export class MovingBox {
  readonly def: DynDef;
  x: number; y: number; z: number; px: number; py: number; pz: number; readonly hw: number; readonly hh: number; readonly hd: number;
  on = true; solid: boolean;
  /** Free for the encounter: phase and timer. */
  state = 0; t = 0; load = 0; tx: number; ty: number; tz: number; speed = 3; shown = 1;
  constructor(def: DynDef) { this.def = def; this.x = this.px = this.tx = def.x; this.y = this.py = this.ty = def.y; this.z = this.pz = this.tz = def.z; this.hw = def.w / 2; this.hh = def.h / 2; this.hd = def.d / 2; this.solid = def.solid; }
}
export interface Hit { t: number; nx: number; ny: number; nz: number; box: MovingBox | null }

const face = new Vector3(), tri1 = new Vector3(), cap = new Vector3(), box = new Box3(), seg = new Line3(), ray = new Ray();

export class CollisionWorld {
  readonly bvh: MeshBVH;
  readonly geometry: BufferGeometry;
  readonly boxes: MovingBox[];
  readonly hit: Hit = { t: 0, nx: 0, ny: 1, nz: 0, box: null };
  grounded = false; groundBox: MovingBox | null = null;
  constructor(pos: ArrayLike<number>, idx: ArrayLike<number>, dyns: readonly DynDef[]) {
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
    this.geometry.setIndex(new BufferAttribute(Uint32Array.from(idx), 1));
    this.bvh = new MeshBVH(this.geometry, { targetLeafSize: 8 });
    this.boxes = dyns.map((d) => new MovingBox(d));
  }
  /** Nearest hit within max, or false. The result is in `hit` and is overwritten by the next call. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, boxes = true): boolean {
    ray.origin.set(ox, oy, oz); ray.direction.set(dx, dy, dz);
    const h = this.hit; h.box = null; h.t = max; let found = false;
    const r = this.bvh.raycastFirst(ray, DoubleSide, 0, max);
    if (r && r.distance < max) { found = true; h.t = r.distance; const f = r.face?.normal; if (f) { const s = f.x * dx + f.y * dy + f.z * dz > 0 ? -1 : 1; h.nx = f.x * s; h.ny = f.y * s; h.nz = f.z * s; } }
    if (boxes) for (const b of this.boxes) {
      if (!b.on || !b.solid) continue;
      let t0 = 0, t1 = h.t, ax = 0, s = 1;
      const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
      let a = (b.x - b.hw - ox) * ix, c = (b.x + b.hw - ox) * ix; if (a > c) { const k = a; a = c; c = k; } if (a > t0) { t0 = a; ax = 0; s = -Math.sign(dx); } if (c < t1) t1 = c;
      a = (b.y - b.hh - oy) * iy; c = (b.y + b.hh - oy) * iy; if (a > c) { const k = a; a = c; c = k; } if (a > t0) { t0 = a; ax = 1; s = -Math.sign(dy); } if (c < t1) t1 = c;
      a = (b.z - b.hd - oz) * iz; c = (b.z + b.hd - oz) * iz; if (a > c) { const k = a; a = c; c = k; } if (a > t0) { t0 = a; ax = 2; s = -Math.sign(dz); } if (c < t1) t1 = c;
      if (t0 < t1 && t0 > 0 && t0 < h.t) { found = true; h.t = t0; h.nx = ax === 0 ? s : 0; h.ny = ax === 1 ? s : 0; h.nz = ax === 2 ? s : 0; h.box = b; }
    }
    return found;
  }
  /** True when nothing solid lies between the two points. */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    return l < 0.01 || !this.ray(ax, ay, az, dx / l, dy / l, dz / l, l - 0.05);
  }
  /** Height of the floor below the point, or null. */
  floor(x: number, y: number, z: number, down: number): number | null { return this.ray(x, y, z, 0, -1, 0, down) ? y - this.hit.t : null; }

  /** Takes a step back when the axis of the body has crossed a wall, as it can between two solids that push against each other. */
  keepOut(px: number, py: number, pz: number, p: Vector3, vel: Vector3): boolean {
    const dx = p.x - px, dz = p.z - pz, l = Math.hypot(dx, dz); if (l < 1e-5) return false; const y = Math.max(p.y, py);
    for (const h of [0.55, 1.2]) if (this.ray(px, y + h, pz, dx / l, 0, dz / l, l, false) && this.hit.ny < 0.55) { p.x = px; p.z = pz; vel.x = vel.z = 0; return true; }
    return false;
  }
  /** Pushes a standing capsule (feet at p) out of everything solid and takes the blocked part out of the velocity. */
  resolve(p: Vector3, vel: Vector3, r: number, h: number): void {
    this.grounded = false; this.groundBox = null;
    seg.start.set(p.x, p.y + r, p.z); seg.end.set(p.x, p.y + h - r, p.z);
    box.makeEmpty(); box.expandByPoint(seg.start); box.expandByPoint(seg.end); box.min.addScalar(-r); box.max.addScalar(r);
    const push = (nx: number, ny: number, nz: number, depth: number, b: MovingBox | null): void => {
      seg.start.x += nx * depth; seg.end.x += nx * depth; seg.start.y += ny * depth; seg.end.y += ny * depth; seg.start.z += nz * depth; seg.end.z += nz * depth;
      if (ny > 0.55) { this.grounded = true; this.groundBox = b; if (vel.y < 0) vel.y = 0; }
      else { const d = vel.x * nx + vel.y * ny + vel.z * nz; if (d < 0) { vel.x -= nx * d; vel.z -= nz * d; if (ny < -0.3) vel.y -= ny * d; } }
    };
    // First the edges of low steps: the foot rises over them instead of running against them.
    let rise = 0; this.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(box),
      intersectsTriangle: (t) => {
        const d = t.closestPointToSegment(seg, tri1, cap), up = cap.y - tri1.y; if (d >= r || up <= 0.004 || cap.y > seg.start.y + 0.001 || up / d > 0.8) return false; t.getNormal(face); if (Math.abs(face.y) < 0.8) return false;
        const flat = Math.hypot(cap.x - tri1.x, cap.z - tri1.z), k = Math.sqrt(Math.max(0, r * r - flat * flat)) - up; if (k > rise) rise = k; return false;
      },
    });
    if (rise > 0 && vel.y < 2) { seg.start.y += rise; seg.end.y += rise; box.max.y += rise; this.grounded = true; if (vel.y < 0) vel.y = 0; }
    this.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(box),
      intersectsTriangle: (t) => {
        const d = t.closestPointToSegment(seg, tri1, cap);
        if (d < r && d > 1e-6) { const k = 1 / d; push((cap.x - tri1.x) * k, (cap.y - tri1.y) * k, (cap.z - tri1.z) * k, r - d, null); }
        return false;
      },
    });
    for (const b of this.boxes) {
      if (!b.on || !b.solid) continue;
      const cx = Math.max(b.x - b.hw, Math.min(b.x + b.hw, seg.start.x)), cz = Math.max(b.z - b.hd, Math.min(b.z + b.hd, seg.start.z)), top = b.y + b.hh, bot = b.y - b.hh;
      const sy = Math.max(seg.start.y, Math.min(seg.end.y, Math.max(bot, Math.min(top, seg.start.y)))), cy = Math.max(bot, Math.min(top, sy));
      const dx = seg.start.x - cx, dy = sy - cy, dz = seg.start.z - cz, d = Math.hypot(dx, dy, dz);
      if (d >= r) continue;
      if (d > 1e-5) push(dx / d, dy / d, dz / d, r - d, b);
      else { // Inside the box: leave through the nearest side, upwards when close to the top.
        const up = top - (seg.start.y - r); if (up < 0.9) { push(0, 1, 0, up, b); continue; }
        const l = b.hw + (seg.start.x - b.x), rr = b.hw - (seg.start.x - b.x), f = b.hd + (seg.start.z - b.z), k = b.hd - (seg.start.z - b.z), mn = Math.min(l, rr, f, k);
        if (mn === l) push(-1, 0, 0, l + r, b); else if (mn === rr) push(1, 0, 0, rr + r, b); else if (mn === f) push(0, 0, -1, f + r, b); else push(0, 0, 1, k + r, b);
      }
    }
    p.set(seg.start.x, seg.start.y - r, seg.start.z);
  }
}
