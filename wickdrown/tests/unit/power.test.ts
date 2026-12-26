import { describe, expect, it } from 'vitest';
import { above, BELOW, Governor, rigOf, START } from '../../src/app/quality.ts';
import { defaultSettings, fresh, parseSave } from '../../src/app/save.ts';
import type { Gfx } from '../../src/render/gfx.ts';
import { LEVELS } from '../../src/render/levels.ts';

const fake = (): Gfx => ({ dyn: 1, w: 1, h: 1, resize: () => undefined }) as unknown as Gfx;
/** Lets the governor see `seconds` of frames that take `cost` ms at full resolution, or the time of the frame cap. */
const play = (g: Governor, x: Gfx, cost: number, seconds: number, least = 1000 / 60): number => { let n = 0; for (let t = 0; t < seconds * 1000;) { const ms = Math.max(least, cost * (0.25 + 0.75 * x.dyn ** 2)); if (g.frame(ms, x)) n++; t += ms; } return n; };

describe('graphics levels', () => {
  it('step down one at a time and end at the lowest', () => { let q = LEVELS[LEVELS.length - 1] ?? 'ultra'; const seen = [q]; for (let i = 0; i < 9; i++) { const n = BELOW[q]; if (n === q) break; expect(LEVELS.indexOf(n)).toBe(LEVELS.indexOf(q) - 1); seen.push((q = n)); } expect(seen).toHaveLength(LEVELS.length); expect(q).toBe('lowest'); });
  it('keep every level, resolution and frame cap in the save', () => { for (const quality of ['auto', ...LEVELS] as const) for (const cap of [0, 30, 60] as const) { const d = fresh(); d.settings.quality = quality; d.settings.cap = cap; d.settings.res = 0.65; d.settings.fps = true; expect(parseSave(JSON.stringify(d)).settings).toEqual(d.settings); } });
  it('read an older save without the new settings, and refuse nonsense', () => { const D = defaultSettings(), old = parseSave(JSON.stringify({ v: 2, tier: 'low', settings: { quality: 'high' } })); expect(old.tier).toBe('low'); expect([old.settings.quality, old.settings.res, old.settings.cap, old.settings.fps]).toEqual(['high', D.res, D.cap, D.fps]); const odd = parseSave(JSON.stringify({ v: 2, tier: 'max', settings: { quality: 'extreme', res: 0, cap: 45, fps: 'yes' } })); expect(odd.tier).toBe(''); expect([odd.settings.quality, odd.settings.res, odd.settings.cap, odd.settings.fps]).toEqual(['auto', 0.5, 0, false]); });
});
describe('automatic resolution', () => {
  it('leaves a fast device alone', () => { const g = new Governor(), x = fake(); expect(play(g, x, 9, 30)).toBe(0); expect(x.dyn).toBe(1); expect(g.calm).toBeGreaterThan(40); });
  it('gives way on a slow one and recovers when it gets easier', () => { const g = new Governor(), x = fake(); play(g, x, 30, 20); expect(x.dyn).toBeLessThan(0.85); expect(x.dyn).toBeGreaterThanOrEqual(0.5); play(g, x, 9, 90); expect(x.dyn).toBe(1); });
  it('asks for a cheaper level when even that is not enough, within a few seconds', () => { const g = new Governor(), x = fake(); expect(play(g, x, 90, 9)).toBeGreaterThan(0); const slow = new Governor(), y = fake(); expect(play(slow, y, 400, 9)).toBeGreaterThan(0); });
  it('does not touch anything once the player has chosen a level', () => { const g = new Governor(), x = fake(); g.enabled = false; expect(play(g, x, 120, 60)).toBe(0); expect(x.dyn).toBe(1); });
  it('keeps a resolution the player has set and changes the level only', () => { const g = new Governor(), x = fake(); g.free = false; expect(play(g, x, 40, 20)).toBeGreaterThan(0); expect(x.dyn).toBe(1); });
  it('takes no notice of single hiccups', () => { const g = new Governor(), x = fake(); for (let i = 0; i < 40; i++) { expect(play(g, x, 9, 2)).toBe(0); g.frame(700, x); } expect(x.dyn).toBe(1); });
  it('does not mistake a frame cap of 30 for a slow device', () => { const g = new Governor(), x = fake(); g.budget = 1000 / 30; expect(play(g, x, 20, 30, 1000 / 30)).toBe(0); expect(x.dyn).toBe(1); });
});
describe('Automatic', () => {
  it('begins at the middle of the five levels, for everyone and without a choice', () => { expect(START).toBe('medium'); expect(LEVELS.indexOf(START)).toBe(2); expect(defaultSettings().quality).toBe('auto'); expect(fresh().tier).toBe(''); });
  it('goes up only with room to spare, never to Ultra, and on a phone not beyond Medium', () => { expect(above('medium', 4, false, 8, '')).toBe('high'); expect(above('medium', 9, false, 8, '')).toBeNull(); expect(above('medium', 2, false, 2, '')).toBeNull(); expect(above('medium', 2, true, 8, '')).toBeNull(); expect(above('low', 4, true, 8, '')).toBe('medium'); expect(above('high', 1, false, 16, '')).toBeNull(); });
  it('does not try a level again that was too much', () => { expect(above('medium', 4, false, 8, 'medium')).toBeNull(); expect(above('low', 4, false, 8, 'medium')).toBe('medium'); });
  it('knows a device again and keeps what it found in the save', () => { expect(rigOf(['desktop', 8, 1920, 1080])).toBe(rigOf(['desktop', 8, 1920, 1080])); expect(rigOf(['desktop', 8, 1920, 1080])).not.toBe(rigOf(['mobile', 8, 915, 412])); const d = fresh(); d.tier = 'low'; d.top = 'medium'; d.rig = 'abc'; const r = parseSave(JSON.stringify(d)); expect([r.tier, r.top, r.rig]).toEqual(['low', 'medium', 'abc']); });
});
