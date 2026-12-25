import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/collision.ts';

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number];
/** World of axis-aligned boxes, given by centre and size. */
function world(...boxes: Box[]): CollisionWorld {
  const pos: number[] = [], idx: number[] = []; for (const [x, y, z, w, h, d] of boxes) { const o = pos.length / 3; for (let i = 0; i < 8; i++) pos.push(x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : -h) / 2, z + (i & 4 ? d : -d) / 2); for (const t of [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]) for (const i of t) idx.push(o + i); }
  return new CollisionWorld(pos, idx, []);
}
const GROUND: Box = [0, -0.5, 0, 40, 1, 40];
/** Walks with constant drive, as the player does. */
function walk(w: CollisionWorld, p: Vector3, vx: number, vz: number, steps: number): Vector3 { const v = new Vector3(); for (let i = 0; i < steps; i++) { const x = p.x, y = p.y, z = p.z; v.x = vx; v.z = vz; v.y -= 22 / 60; p.addScaledVector(v, 1 / 60); w.resolve(p, v, 0.36, 1.75); w.keepOut(x, y, z, p, v); } return p; }

describe('collision', () => {
  it('walks over low steps without a jump', () => { for (const h of [0.1, 0.2, 0.3]) { const p = walk(world(GROUND, [3, h / 2, 0, 4, h, 4]), new Vector3(0, 0, 0), 6, 0, 30); expect(p.x, `step ${h}`).toBeGreaterThan(2.4); expect(p.y).toBeCloseTo(h, 1); } });
  it('is stopped by anything higher', () => { const p = walk(world(GROUND, [3, 0.45, 0, 4, 0.9, 4]), new Vector3(0, 0, 0), 6, 0, 60); expect(p.x).toBeLessThan(0.7); expect(p.y).toBeLessThan(0.1); });
  it('never ends up inside a wall, whatever pushes from which side', () => { const a: Box = [2, 1, -0.95, 1.6, 2, 1.6], b: Box = [2, 1, 0.95, 1.6, 2, 1.6], w = world(GROUND, a, b); for (let k = 0; k < 40; k++) { const p = walk(w, new Vector3(0, 0, (k - 20) * 0.05), 6 + (k % 4) * 5, ((k % 7) - 3) * 2, 90); for (const [x, , z, bw, , bd] of [a, b]) expect(Math.abs(p.x - x) < bw / 2 && Math.abs(p.z - z) < bd / 2, `run ${k}`).toBe(false); } });
});
