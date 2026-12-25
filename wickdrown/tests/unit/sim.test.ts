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
describe('fairness', () => {
  it('a false lantern left alone on another island comes back, but stays put while others still fight', () => {
    for (const company of [false, true]) {
      const s = make(CAMPAIGN.find((d) => d.id === 'l3') as EncounterDef), i = emptyInput(), far = s.level.spawns.find((q) => q.tag === 'i2') ?? s.level.spawns.at(-1); if (!far) throw new Error('no spawn'); const e = s.spawn('falselantern', far.x, far.y, far.z); if (!e) throw new Error('no lantern'); e.st = 1; e.t = 0;
      for (let k = 0; k < 60 * 25; k++) { s.player.hp = 100; for (const f of s.foes) if (f.alive && f !== e && !(company && f.type === 'husk')) f.alive = false; i.yaw = Math.atan2(far.x - s.player.p.x, far.z - s.player.p.z); s.step(i); s.eventCount = 0; }
      expect(e.alive).toBe(true); expect(Math.hypot(e.x - far.x, e.z - far.z) > 3).toBe(!company);
    }
  });
  it('enemies find a player who hides in a corner of the first bridge island', () => { const s = make(CAMPAIGN.find((d) => d.id === 'a1') as EncounterDef), i = emptyInput(); for (let k = 0; k < 240; k++) { s.player.p.set(-8.8, 0, 33.3); s.player.hp = 100; s.step(i); s.eventCount = 0; } const e = s.foes.filter((f) => f.alive && !f.def.fly); expect(e.length).toBeGreaterThan(0); for (const f of e) expect(s.flowP[s.nav.nearest(f.x, f.z)]).not.toBe(65535); });
  it('enemies on the square find a player at the edge of the pier', () => { const s = make(first), i = emptyInput(); for (let k = 0; k < 40; k++) { s.player.p.set(1.4, 0.12, 34); s.player.hp = 100; s.step(i); s.eventCount = 0; } expect(s.flowP[s.nav.nearest(0, 5)]).toBeLessThan(400); });
  it('flying enemies stay near the ground over an abyss', () => { const s = make(CAMPAIGN.find((d) => d.id === 'a1') as EncounterDef), i = emptyInput(), m = s.spawn('moth', 0.6, 0, 12.4); for (let k = 0; k < 1800; k++) { s.player.hp = 100; s.player.p.set(0.6, -2, 12.4); s.step(i); s.eventCount = 0; } expect(m?.y ?? 0).toBeLessThan(9); });
});

describe('nobody gets locked in', () => {
  const weir = () => { const def = CAMPAIGN.find((e) => e.id === 'v2')!; return new Sim({ level: buildArena(def.arena), def, seed: 5, difficulty: 'flame', upgrades: {}, slots: ['snapwick', null] }); };
  it('brings back a player who stands inside a closed house', () => {
    const s = weir(), p = s.player, i = emptyInput(), home = p.p.clone(); p.p.set(1.5, -0.3, -30.37); p.prev.copy(p.p); const hp = p.hp;
    for (let k = 0; k < 180; k++) { s.step(i); s.eventCount = 0; } expect(p.p.distanceTo(home)).toBeLessThan(3); expect(p.hp).toBe(hp);
  });
  it('does not let the player dive below the wall of the house at low water', () => {
    const s = weir(), p = s.player, i = emptyInput(); for (let n = 0; n < 24; n++) { for (const f of s.foes) f.alive = false; p.hp = p.maxHp; p.p.set(n % 2 ? 5.6 : -5.6, 0.2, -30 + (n / 24) * 4); p.prev.copy(p.p); p.v.set(0, 0, 0); i.mz = 1; for (let k = 0; k < 100; k++) { i.yaw = Math.atan2(p.p.x, p.p.z + 28.5) + Math.sin(k + n) * 0.6; i.dash = k % 25 === n % 25; s.step(i); s.eventCount = 0; expect(Math.abs(p.p.x) > 4 || p.p.z > -25.5).toBe(true); } }
  });
});
