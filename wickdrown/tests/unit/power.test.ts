import { describe, expect, it } from 'vitest';
import { BELOW, Governor } from '../../src/app/quality.ts';
import { defaultSettings, fresh, parseSave } from '../../src/app/save.ts';
import type { Gfx } from '../../src/render/gfx.ts';
import { LEVELS } from '../../src/render/levels.ts';

const fake = (): Gfx => ({ dyn: 1, w: 1, h: 1, resize: () => undefined }) as unknown as Gfx;
/** Lets the governor see `seconds` of frames that take `cost` ms at full resolution, or the time of the frame cap. */
const play = (g: Governor, x: Gfx, cost: number, seconds: number, least = 1000 / 60): void => { for (let t = 0; t < seconds * 1000;) { const ms = Math.max(least, cost * (0.25 + 0.75 * x.dyn ** 2)); g.frame(ms, x); t += ms; } };

describe('graphics levels', () => {
  it('step down one at a time and end at the lowest', () => { let q = LEVELS[LEVELS.length - 1] ?? 'ultra'; const seen = [q]; for (let i = 0; i < 9; i++) { const n = BELOW[q]; if (n === q) break; expect(LEVELS.indexOf(n)).toBe(LEVELS.indexOf(q) - 1); seen.push((q = n)); } expect(seen).toHaveLength(LEVELS.length); expect(q).toBe('lowest'); });
  it('keep every level, resolution and frame cap in the save', () => { for (const quality of ['auto', ...LEVELS] as const) for (const cap of [0, 30, 60] as const) { const d = fresh(); d.settings.quality = quality; d.settings.cap = cap; d.settings.res = 0.65; d.settings.fps = true; expect(parseSave(JSON.stringify(d)).settings).toEqual(d.settings); } });
  it('read an older save without the new settings, and refuse nonsense', () => { const D = defaultSettings(), old = parseSave(JSON.stringify({ v: 2, tier: 'low', settings: { quality: 'high' } })); expect(old.tier).toBe('low'); expect([old.settings.quality, old.settings.res, old.settings.cap, old.settings.fps]).toEqual(['high', D.res, D.cap, D.fps]); const odd = parseSave(JSON.stringify({ v: 2, tier: 'max', settings: { quality: 'extreme', res: 0, cap: 45, fps: 'yes' } })); expect(odd.tier).toBe(''); expect([odd.settings.quality, odd.settings.res, odd.settings.cap, odd.settings.fps]).toEqual(['auto', 0.5, 0, false]); });
});
describe('automatic resolution', () => {
  it('leaves a fast device alone', () => { const g = new Governor(), x = fake(); play(g, x, 9, 30); expect(x.dyn).toBe(1); expect(g.starved).toBe(0); });
  it('gives way on a slow one and recovers when it gets easier', () => { const g = new Governor(), x = fake(); play(g, x, 30, 20); expect(x.dyn).toBeLessThan(0.85); expect(x.dyn).toBeGreaterThanOrEqual(0.5); play(g, x, 9, 90); expect(x.dyn).toBe(1); });
  it('reports a device that stays too slow even then', () => { const g = new Governor(), x = fake(); play(g, x, 90, 30); expect(x.dyn).toBeCloseTo(0.5); expect(g.starved).toBeGreaterThan(2); });
  it('does not mistake a frame cap of 30 for a slow device', () => { const g = new Governor(), x = fake(); g.budget = 1000 / 30; play(g, x, 20, 30, 1000 / 30); expect(x.dyn).toBe(1); expect(g.starved).toBe(0); });
});
