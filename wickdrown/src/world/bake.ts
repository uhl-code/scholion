import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Bucket, Lamp, LevelData } from './builder.ts';
import { lookOf } from './look.ts';

const lin = (c: number, s: number): number => (((c >> s) & 255) / 255) ** 2.2;
/** Light of lamps and corona (square-root coded) and ambient occlusion for every vertex, in the order of the buckets. */
export function bakeLevel(level: LevelData, rays = 20): Uint8Array {
  const pos: number[] = [], idx: number[] = [], all: Bucket[] = [...level.buckets]; let total = 0;
  for (const b of level.buckets) { if (b.mat === 'glow') { total += b.pos.length / 3; continue; } const o = pos.length / 3; for (const v of b.pos) pos.push(v); for (const i of b.idx) idx.push(o + i); total += b.pos.length / 3; }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(new BufferAttribute(Uint32Array.from(idx), 1)); const bvh = new MeshBVH(g, { targetLeafSize: 6 });
  let dynN = 0; for (const d of level.dyns) for (const b of d.buckets) dynN += b.pos.length / 3; const out = new Uint8Array((total + dynN) * 4), look = lookOf(level.region), sun = new Vector3(...look.sun).normalize(), sc = [16, 8, 0].map((s) => lin(look.sunColor, s) * look.sunK * (level.indoor ? 1.5 : 1)) as [number, number, number], ray = new Ray(), n = new Vector3(), p = new Vector3(), d = new Vector3(), t = new Vector3(), u = new Vector3();
  const blocked = (max: number): boolean => { const h = bvh.raycastFirst(ray, DoubleSide, 0.01, max); return h !== null && h.distance < max; };
  const dirs: [number, number, number][] = []; for (let i = 0; i < rays; i++) { const z = Math.sqrt((i + 0.5) / rays), r = Math.sqrt(1 - z * z), a = i * 2.39996; dirs.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
  const cell = 8, grid = new Map<string, Lamp[]>(); for (const l of level.lamps) { const k = Math.ceil(l.range / cell); for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) { const key = `${Math.floor(l.x / cell) + i}|${Math.floor(l.z / cell) + j}`; const a = grid.get(key); if (a) a.push(l); else grid.set(key, [l]); } }
  let w = 0; const vert = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, dyn: boolean): void => {
    n.set(nx, ny, nz); p.set(px, py, pz).addScaledVector(n, 0.035); let open = 0;
    t.set(Math.abs(ny) > 0.9 ? 1 : 0, Math.abs(ny) > 0.9 ? 0 : 1, 0).cross(n).normalize(); u.crossVectors(n, t); const twist = ((px * 12.9898 + py * 78.233 + pz * 37.719) * 43758.5453) % 6.283, ct = Math.cos(twist), st = Math.sin(twist);
    if (!dyn) { for (const q of dirs) { const a = q[0] * ct - q[1] * st, b = q[0] * st + q[1] * ct; d.set(0, 0, 0).addScaledVector(t, a).addScaledVector(u, b).addScaledVector(n, q[2]); ray.origin.copy(p); ray.direction.copy(d); const h = bvh.raycastFirst(ray, DoubleSide, 0.01, 5); open += h ? Math.min(1, h.distance / 5) ** 0.7 : 1; } open /= rays; } else open = 0.85;
    let r = 0, gr = 0, bl = 0; const sd = n.dot(sun); if (sd > 0 && !dyn) { ray.origin.copy(p); ray.direction.copy(sun); if (!blocked(90)) { r += sc[0] * sd; gr += sc[1] * sd; bl += sc[2] * sd; } }
    for (const l of grid.get(`${Math.floor(px / cell)}|${Math.floor(pz / cell)}`) ?? []) {
      d.set(l.x - p.x, l.y - p.y, l.z - p.z); const q = d.length(); if (q > l.range || q < 0.01) continue; d.multiplyScalar(1 / q); const fall = (1 - (q / l.range) ** 2) ** 2 / (0.55 + q * q * 0.32), nl = n.dot(d); let k = 0.13 * open;
      if (nl > -0.1) { ray.origin.copy(p); ray.direction.copy(d); if (dyn || q < 0.45 || !blocked(q - 0.4)) k += Math.max(0, nl * 0.85 + 0.15); } k *= fall * l.power * 0.26; r += lin(l.color, 16) * k; gr += lin(l.color, 8) * k; bl += lin(l.color, 0) * k;
    }
    const e = (v: number): number => Math.round(Math.min(1, Math.sqrt(v / 4)) * 255); out[w++] = e(r); out[w++] = e(gr); out[w++] = e(bl); out[w++] = Math.round(open * 255);
  };
  for (const b of all) for (let i = 0; i < b.pos.length; i += 3) vert(b.pos[i] as number, b.pos[i + 1] as number, b.pos[i + 2] as number, b.nrm[i] as number, b.nrm[i + 1] as number, b.nrm[i + 2] as number, false);
  for (const q of level.dyns) for (const b of q.buckets) for (let i = 0; i < b.pos.length; i += 3) vert(q.x + (b.pos[i] as number), q.y + (b.pos[i + 1] as number), q.z + (b.pos[i + 2] as number), b.nrm[i] as number, b.nrm[i + 1] as number, b.nrm[i + 2] as number, true);
  return out;
}
