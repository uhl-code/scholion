import type { Bucket, LevelData } from './builder.ts';

/** Turns triangles whose winding disagrees with their normals, so that back faces can be culled. */
export function fixWinding(level: LevelData): void { const all: Bucket[] = [...level.buckets]; for (const d of level.dyns) all.push(...d.buckets); for (const b of all) fix(b); }
function fix(b: Bucket): void {
  const P = b.pos, N = b.nrm, I = b.idx, at = (a: readonly number[], i: number): number => a[i] as number;
  for (let k = 0; k < I.length; k += 3) {
    const a = at(I, k) * 3, c = at(I, k + 1) * 3, e = at(I, k + 2) * 3, ux = at(P, c) - at(P, a), uy = at(P, c + 1) - at(P, a + 1), uz = at(P, c + 2) - at(P, a + 2), vx = at(P, e) - at(P, a), vy = at(P, e + 1) - at(P, a + 1), vz = at(P, e + 2) - at(P, a + 2);
    if ((uy * vz - uz * vy) * (at(N, a) + at(N, c) + at(N, e)) + (uz * vx - ux * vz) * (at(N, a + 1) + at(N, c + 1) + at(N, e + 1)) + (ux * vy - uy * vx) * (at(N, a + 2) + at(N, c + 2) + at(N, e + 2)) < 0) { const t = I[k + 1] as number; I[k + 1] = I[k + 2] as number; I[k + 2] = t; }
  }
}
export const vertexCount = (l: LevelData): number => { let n = 0; for (const b of l.buckets) n += b.pos.length / 3; for (const d of l.dyns) for (const b of d.buckets) n += b.pos.length / 3; return n; };
