import { describe, expect, it } from 'vitest';
import { Bot, SKILLS } from '../../src/qa/bot.ts';
import { CAMPAIGN } from '../../src/sim/data.ts';
import type { EncounterDef } from '../../src/sim/data.ts';
import { DT, Sim } from '../../src/sim/sim.ts';
import { emptyInput } from '../../src/sim/state.ts';
import type { InputFrame } from '../../src/sim/state.ts';
import { ARENA_IDS, buildArena } from '../../src/world/arenas/index.ts';

const ready = CAMPAIGN.filter((d) => ARENA_IDS.includes(d.arena)), first = ready[0] as EncounterDef;
const make = (d: EncounterDef, seed = 5): Sim => new Sim({ level: buildArena(d.arena), def: d, seed, difficulty: 'flame', upgrades: { ricochet: 1, tamemoth: 1 }, slots: ['snapwick', 'scattercoal'] });
const hash = (s: Sim): string => { const p = s.player; return [s.tick, p.p.x, p.p.y, p.p.z, p.hp, p.light, s.score, ...s.foes.filter((e) => e.alive).flatMap((e) => [e.id, e.x, e.y, e.z, e.hp])].map((v) => v.toPrecision(12)).join(); };
/** Input that depends on the simulated moment only, as from a recording. */
const script = (tick: number, o: InputFrame): InputFrame => { const t = tick * DT; o.mx = Math.sin(t * 0.7); o.mz = Math.cos(t * 0.45); o.yaw = Math.sin(t * 0.33) * 3; o.pitch = Math.sin(t) * 0.2; o.fire = tick % 40 < 22; o.dash = tick % 131 === 0; o.jump = tick % 97 === 0; o.jumpHeld = o.jump; o.swap = tick % 301 === 0; o.flare = tick % 577 === 0; return o; };
/** Drives the simulation the way the game loop does, at a given picture rate. */
function play(hz: number, seconds: number): string { const s = make(first), i = emptyInput(); let acc = 0; while (s.tick < seconds * 60) { acc += 1 / hz; while (acc >= DT - 1e-12 && s.tick < seconds * 60) { acc -= DT; s.step(script(s.tick, i)); s.eventCount = 0; } } return hash(s); }

describe('simulation', () => {
  it('is identical at 30, 60, 144 and uneven picture rates', () => { const a = play(60, 40); expect(play(30, 40)).toBe(a); expect(play(144, 40)).toBe(a); expect(play(47.3, 40)).toBe(a); });
  it('repeats exactly for a seed and differs for another', () => { const go = (seed: number): string => { const s = make(first, seed), b = new Bot(SKILLS.average, 2); for (let k = 0; k < 1800; k++) { s.step(b.think(s, DT)); s.eventCount = 0; } return hash(s); }; expect(go(5)).toBe(go(5)); expect(go(5)).not.toBe(go(6)); });
});
describe('encounters', () => { it.each(ready.map((d) => [d.id, d] as const))('%s can be finished', (_id, d) => { const s = make(d), b = new Bot(SKILLS.good, 4); s.player.maxHp = s.player.hp = 900; for (let k = 0; k < 60 * 420 && !s.encounter.done && !s.player.dead; k++) { s.step(b.think(s, DT)); s.eventCount = 0; } expect(s.player.dead).toBe(false); expect(s.encounter.done).toBe(true); expect(Number.isFinite(s.score)).toBe(true); }); });
