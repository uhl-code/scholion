import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { settle } from '../../src/render/litter.ts';
import type { Spot } from '../../src/render/litter.ts';
import { CAMPAIGN } from '../../src/sim/data.ts';
import type { EncounterDef } from '../../src/sim/data.ts';
import { Sim } from '../../src/sim/sim.ts';
import { buildArena } from '../../src/world/arenas/index.ts';
import type { LevelData } from '../../src/world/builder.ts';

const spot = (x: number, y: number, z: number): Spot => ({ x, y, z, up: new Vector3(0, 1, 0) });

describe('small things on the ground', () => {
  it('rest on a floor that can be seen, or are left out', () => {
    const level = { buckets: [{ mat: 'stone', pos: [0, 1, 0, 0, 1, 4, 4, 1, 0, 4, 2, 4], idx: [0, 1, 2, 2, 1, 3] }] } as unknown as LevelData, near = spot(1, 1.1, 1), out = settle(level, [near, spot(1, 4, 1), spot(9, 1, 1)]);
    expect(out).toEqual([near]); expect(near.y).toBeCloseTo(1); expect(near.up.y).toBeCloseTo(1); const slope = spot(3.5, 1.7, 3.5); expect(settle(level, [slope])).toHaveLength(1); expect(slope.y).toBeCloseTo(1.75); expect(slope.up.y).toBeLessThan(0.99);
  });
  it('never lie on the invisible walls around the village square, and most places stay usable everywhere', () => {
    for (const id of new Set(CAMPAIGN.map((d) => d.arena))) {
      const d = CAMPAIGN.find((q) => q.arena === id) as EncounterDef, level = buildArena(id), sim = new Sim({ level, def: d, seed: 1, difficulty: 'flame', upgrades: {}, slots: ['snapwick', null] }), nav = sim.nav, spots: Spot[] = [];
      for (let i = 0; i < nav.base.length; i += 3) { const y = nav.base[i] as number; if (!Number.isNaN(y)) spots.push(spot(level.min[0] + ((i % nav.w) + 0.5) * 0.5, y, level.min[1] + (((i / nav.w) | 0) + 0.5) * 0.5)); }
      const n = spots.length, out = settle(level, spots); expect(out.length, id).toBeGreaterThan(n * 0.75); if (id === 'v_square') expect(Math.max(...out.map((q) => q.y))).toBeLessThan(1.5);
    }
  });
});
