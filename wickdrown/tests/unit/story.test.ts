import { describe, expect, it } from 'vitest';
import { TEXT } from '../../src/app/i18n.ts';
import type { Key } from '../../src/app/i18n.ts';
import { LENGTH, LINES, shotAt, SOUNDS } from '../../src/app/story.ts';
import { SOUNDS as MADE } from '../../src/audio/sounds.ts';
import { close, CARRY, joints, SHOOT } from '../../src/render/creatures/hands.ts';
import { CAMPAIGN } from '../../src/sim/data.ts';

describe('the story', () => {
  it('stays short and every sentence can be read', () => { expect(LENGTH).toBeLessThan(20); LINES.forEach((l, i) => { for (const g of ['en', 'de'] as const) { const s = TEXT[g][l.key] as string; expect(s.length / (l.to - l.from), s).toBeLessThan(20); } if (i) expect(l.from).toBeGreaterThan(LINES[i - 1]!.to); }); expect(LINES.at(-1)!.to).toBeLessThanOrEqual(LENGTH); });
  it('goes from day to night once and ends in the eyes of the player', () => { let p = shotAt(0); expect([p.day, p.rise, p.drink, p.eyes, p.hands]).toEqual([1, 0, 0, 0, 0]); for (let t = 0; t <= LENGTH; t += 0.05) { const q = shotAt(t); expect(q.day).toBeLessThanOrEqual(p.day); expect(q.eyes).toBeGreaterThanOrEqual(p.eyes); if (q.drink > 0) expect(q.rise).toBeGreaterThan(0.8); p = q; } expect([p.day, p.rise, p.drink, p.eyes, p.hands]).toEqual([0, 1, 1, 1, 1]); });
  it('uses only sounds that exist', () => { for (const s of SOUNDS) { expect(s.name in MADE, s.name).toBe(true); expect(s.at).toBeLessThan(LENGTH); } });
  it('has a sentence for every fight after the first and for every region', () => { for (const g of ['en', 'de'] as const) { for (const d of CAMPAIGN) if (!d.opening) expect(TEXT[g][`tale.${d.id}` as Key]?.length, d.id).toBeGreaterThan(20); for (const r of [0, 1, 2]) expect(TEXT[g][`done.tale.${r}` as Key]?.length).toBeGreaterThan(20); } });
});
describe('the hands', () => {
  const len = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  it('have the proportions of a hand: the middle finger is the longest, each bone shorter than the one before', () => { for (const p of [CARRY, SHOOT]) { const l = joints(p).map((f) => [len(f[0]!, f[1]!), len(f[1]!, f[2]!), len(f[2]!, f[3]!)]), sum = l.map((q) => q[0]! + q[1]! + q[2]!); expect(Math.max(...sum)).toBe(sum[1]); expect(Math.min(...sum)).toBe(sum[3]); for (const q of l) { expect(q[0]).toBeGreaterThan(q[1]!); expect(q[1]).toBeGreaterThan(q[2]!); } } });
  it('close around what they hold without bending further than a joint can', () => { for (const p of [CARRY, SHOOT]) for (const i of [0, 1, 2, 3]) { if (p.flex[i]) continue; const a = close(i, p.spread[i]!, p.bar); expect(a[0]).toBeLessThanOrEqual(92); expect(a[1]).toBeLessThanOrEqual(108); expect(a[2]).toBeLessThanOrEqual(72); expect(a[0] + a[1] + a[2]).toBeGreaterThan(120); } });
  it('are a right hand as sculpted: thumb on the left with the back of the hand up, and the index finger reaches the trigger', () => { for (const p of [CARRY, SHOOT]) expect(p.thumb[1][0]).toBeLessThan(joints(p)[0]![0]![0]); const f = joints(SHOOT)[0]!; const at = (q: readonly number[]): number[] => { const d = [q[0]! - SHOOT.bar.p[0], q[1]! - SHOOT.bar.p[1], q[2]! - SHOOT.bar.p[2]]; return [d[1]!, -d[0]! - 0.011, d[2]! + 0.003]; }; const a = at(f[1]!), b = at(f[2]!), t = a[0]! / (a[0]! - b[0]!), y = a[1]! + (b[1]! - a[1]!) * t, z = a[2]! + (b[2]! - a[2]!) * t; expect(Math.abs(y - 0.02)).toBeLessThan(0.012); expect(z).toBeLessThan(-0.042); expect(z).toBeGreaterThan(-0.067); });
});
