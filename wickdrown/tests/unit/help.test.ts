import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/app/coach.ts';
import { TEXT } from '../../src/app/i18n.ts';
import { BRIGHT, CAMPAIGN, DARK, PLAYER } from '../../src/sim/data.ts';
import { DT, Sim } from '../../src/sim/sim.ts';
import { emptyInput } from '../../src/sim/state.ts';
import { buildArena } from '../../src/world/arenas/index.ts';

const start = (id: string, second: 'scattercoal' | null = null): Sim => { const def = CAMPAIGN.find((e) => e.id === id)!; const s = new Sim({ level: buildArena(def.arena), def, seed: 5, difficulty: 'flame', upgrades: {}, slots: ['snapwick', second] }); s.player.hp = s.player.maxHp = 1e6; return s; };
/** Runs the simulation and collects the hints it gives. */
const run = (s: Sim, sec: number, each: () => void = () => undefined, i = emptyInput()): string[] => { const l: string[] = []; for (let k = 0; k < sec / DT; k++) { each(); s.step(i); for (let e = 0; e < s.eventCount; e++) if (s.events[e]!.k === 'hint') l.push(s.events[e]!.s); s.eventCount = 0; } return l; };

describe('what the page on how to play says is true', () => {
  it('names the numbers the rules use', () => {
    const s = start('v3'); expect(s.flareCost).toBe(30); for (const l of ['en', 'de'] as const) { expect(TEXT[l]['help.flare.d']).toContain('30'); expect(TEXT[l]['help.dark']).toContain(String(DARK)); expect(TEXT[l]['help.bright']).toContain(String(BRIGHT)); expect(TEXT[l]['help.dark.d']).toContain('60 %'); expect(TEXT[l]['help.dry.d']).toContain('20'); }
    s.player.light = 10; expect(s.dmgMul()).toBeCloseTo(1.6); s.player.light = 50; expect(s.dmgMul()).toBe(1); s.player.light = 0; run(s, 6, () => { for (const m of s.embers) m.on = false; }); expect(Math.round(s.player.light)).toBe(20);
  });
  it('a cold lamp is lit by shooting it and staying close', () => {
    const s = start('v2'), i = emptyInput(), b = s.beacons[0]!; s.player.p.set(b.x + 4, b.y, b.z); const near = (): void => { s.player.p.set(b.x + 4, b.y, b.z); s.player.light = 90; s.water = -99; };
    const aim = (): void => { near(); const dx = b.x - s.player.p.x, dy = b.y + 1.2 - (s.player.p.y + PLAYER.eye), dz = b.z - s.player.p.z; i.yaw = Math.atan2(-dx, -dz); i.pitch = Math.atan2(dy, Math.hypot(dx, dz)); i.fire = b.fuel < b.need; for (const e of s.foes) e.alive = false; };
    const h = run(s, 14, aim, i); expect(h).toContain('kindle'); expect(b.fuel).toBeGreaterThanOrEqual(b.need); expect(h).toContain('catch'); expect(s.encounter.key).toBe('catch'); run(s, 18, aim, i); expect(b.lit).toBe(true);
  });
  it('a flare feeds a lamp beside the player, and a lamp under water says why nothing happens', () => {
    const s = start('v2'), b = s.beacons[0]!; s.player.p.set(b.x + 4, b.y, b.z); s.player.light = 90; s.water = -99; s.flare(); expect(b.fuel).toBeGreaterThan(0); s.eventCount = 0; const f = b.fuel; s.water = b.y + 1; s.player.flareCool = 0; s.player.light = 90; s.flare(); expect(b.fuel).toBe(f); expect(s.events.slice(0, s.eventCount).some((e) => e!.k === 'hint' && e!.s === 'wet')).toBe(true);
  });
  it('every hint has a text', () => { for (const k of ['move', 'fire', 'embers', 'dash', 'beacon', 'reveal', 'dark', 'bright', 'hunt', 'blackout', 'bridge', 'index', 'cantor', 'beam', 'lens', 'kindle', 'catch', 'wet', 'hold', 'escort', 'wispout', 'dry', 'flare', 'swap', 'jump']) for (const l of ['en', 'de'] as const) expect(`hint.${k}` in TEXT[l], k).toBe(true); for (const k of ['great', 'catch', 'crosslamp']) expect(`obj.${k}` in TEXT.en).toBe(true); });
});
describe('coach', () => {
  const coach = (s: Sim, known: Record<string, number>, c = new Coach(), sec = 8, each: () => void = () => undefined): string[] => { const l: string[] = []; run(s, sec, () => { each(); const k = c.step(s, known, true, DT); if (k) l.push(k); }); return l; };
  it('explains the change of weapon once a second one is there, until it was done', () => {
    const calm = (s: Sim) => (): void => { for (const e of s.foes) e.alive = false; }, a = start('v3'); expect(coach(a, {}, new Coach(), 8, calm(a))).not.toContain('swap'); const known: Record<string, number> = {}, c = new Coach(), s = start('v3', 'scattercoal'); expect(coach(s, known, c, 20, calm(s)).filter((k) => k === 'swap')).toHaveLength(1);
    const again = start('v3', 'scattercoal'); expect(coach(again, known, c, 8, calm(again))).toContain('swap'); c.did(known, 'swap'); const last = start('v3', 'scattercoal'); expect(coach(last, known, c, 20, calm(last))).not.toContain('swap');
  });
  it('explains the flare when three are close and the light suffices', () => {
    const crowd = (light: number): string[] => { const s = start('v3'), k = {}; return coach(s, k, new Coach(), 14, () => { s.player.light = light; let n = 0; for (const e of s.foes) if (e.alive && n < 4) { e.x = s.player.p.x + 3 + n; e.z = s.player.p.z; n++; } }); }; expect(crowd(80)).toContain('flare'); expect(crowd(12)).not.toContain('flare');
  });
  it('never speaks over another hint or in the first lesson', () => { const s = start('v1', 'scattercoal'), c = new Coach(); expect(coach(s, {}, c, 12)).toEqual([]); const q = start('v3', 'scattercoal'); let any = false; run(q, 12, () => { if (c.step(q, {}, false, DT)) any = true; }); expect(any).toBe(false); });
});
