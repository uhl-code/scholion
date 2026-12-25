import { describe, expect, it } from 'vitest';
import { resample, SR } from '../../src/audio/dsp.ts';
import { impulse } from '../../src/audio/sounds.ts';
import { TEXT } from '../../src/app/i18n.ts';
import { DEEDS, LEVELS, levelOf, unlockAt } from '../../src/app/meta.ts';
import { DAILY_LENGTH, encounterAt, newRun, offerUpgrades, offerWeapons, takeUpgrade, takeWeapon, wonEncounter } from '../../src/app/run.ts';
import { defaultSettings, fresh, parseSave } from '../../src/app/save.ts';
import { CAMPAIGN, ENEMIES, UPGRADES, WEAPON_IDS } from '../../src/sim/data.ts';
import { newTally } from '../../src/sim/state.ts';
import { ICONS } from '../../src/ui/icons.ts';

describe('texts', () => {
  it('has the same placeholders in both languages and nothing empty', () => { for (const k of Object.keys(TEXT.en) as (keyof typeof TEXT.en)[]) { const ph = (s: string): string => (s.match(/\{\w+\}/g) ?? []).sort().join(); expect(TEXT.de[k], k).toBeTruthy(); expect(ph(TEXT.de[k]), k).toBe(ph(TEXT.en[k])); } });
  it('names everything the game can show', () => { const has = (k: string): void => { expect(k in TEXT.en, k).toBe(true); }; for (const u of UPGRADES) { has(`up.${u.id}`); has(`up.${u.id}.d`); expect(ICONS[u.id], u.id).toBeTruthy(); } for (const w of WEAPON_IDS) { has(`wp.${w}`); has(`wp.${w}.d`); expect(ICONS[w]).toBeTruthy(); } for (const e of Object.keys(ENEMIES)) if (e !== 'hand') { has(`foe.${e}`); has(`tip.${e}`); } for (const d of CAMPAIGN) { has(`enc.${d.id}`); has(`obj.${d.type}`); has(`region.${d.region}`); } for (const a of DEEDS) { has(`ach.${a}`); has(`ach.${a}.d`); } });
});
describe('campaign', () => {
  it('has four regions with a boss each and never the same type twice in a row', () => { expect(CAMPAIGN).toHaveLength(20); expect(new Set(CAMPAIGN.map((d) => d.type)).size).toBeGreaterThanOrEqual(8); CAMPAIGN.forEach((d, i) => { if (i) expect(d.type).not.toBe(CAMPAIGN[i - 1]?.type); }); for (let r = 0; r < 4; r++) expect(CAMPAIGN.filter((d) => d.region === r).at(-1)?.boss).toBeTruthy(); });
  it('has enough upgrades that change how it plays', () => { expect(UPGRADES.length).toBeGreaterThanOrEqual(30); expect(UPGRADES.filter((u) => u.play).length).toBeGreaterThanOrEqual(12); });
});
describe('runs', () => {
  it('offers the same three different upgrades after a reload, never a maxed one', () => { for (let s = 1; s < 60; s++) { const r = newRun('endless', s, 'flame', 9); for (let k = 0; k < 40; k++) { r.step = k; const a = offerUpgrades(r, 9); expect(offerUpgrades(structuredClone(r), 9)).toEqual(a); expect(new Set(a).size).toBe(a.length); if (k < 25) expect(a.length).toBe(3); for (const id of a) expect(r.up[id] ?? 0).toBeLessThan(UPGRADES.find((u) => u.id === id)?.max ?? 0); if (a[0]) { r.pending = ['upgrade']; takeUpgrade(r, a[0]); } } } });
  it('a reroll changes the offer', () => { let diff = 0; for (let s = 1; s < 40; s++) { const r = newRun('campaign', s, 'flame', 1), a = offerUpgrades(r, 1).join(); r.reroll = 1; if (offerUpgrades(r, 1).join() !== a) diff++; } expect(diff).toBeGreaterThan(35); });
  it('builds endless and daily runs without repeating a type, with a boss every fifth time', () => { for (let s = 1; s < 30; s++) for (const mode of ['endless', 'daily'] as const) { const r = newRun(mode, s, 'flame', 1); let last = ''; for (let k = 0; k < (mode === 'daily' ? DAILY_LENGTH : 25); k++) { r.step = k; const e = encounterAt(r, 2); expect(e).not.toBeNull(); expect(e).toEqual(encounterAt(structuredClone(r), 2)); const t = e?.def.type ?? ''; expect(t).not.toBe(last); last = t; if (k % 5 === 4) expect(t).toBe('boss'); if (mode === 'endless') expect(e?.def.region).toBeLessThan(2); } } expect(encounterAt({ ...newRun('daily', 4, 'flame', 1), step: DAILY_LENGTH })).toBeNull(); });
  it('queues rewards after a win and none after the last encounter', () => { const r = newRun('campaign', 3, 'flame', 1); CAMPAIGN.forEach((d) => { expect(encounterAt(r)?.def.id).toBe(d.id); wonEncounter(r, d, 100, newTally(), 60, 4); if (r.step < CAMPAIGN.length) expect(r.pending).toContain('upgrade'); else expect(r.pending).toEqual([]); if (d.weapon) { if (r.step < CAMPAIGN.length) { expect(r.pending[0]).toBe('weapon'); const o = offerWeapons(r, d); expect(o.length).toBeGreaterThan(0); expect(r.slots).not.toContain(o[0]); takeWeapon(r, o[0] ?? null, 0); } } while (r.pending.length) takeUpgrade(r, offerUpgrades(r, 9)[0] ?? 'thrift'); }); expect(encounterAt(r)).toBeNull(); });
});
describe('meta', () => { it('unlocks something at every level', () => { for (let l = 2; l <= LEVELS.length; l++) expect(unlockAt(l), String(l)).toBeTruthy(); expect(levelOf(0)).toBe(1); expect(levelOf(1e9)).toBe(LEVELS.length); }); });
describe('save', () => {
  it('survives a round trip', () => { const d = fresh(); d.run = newRun('campaign', 9, 'ash', 1); d.run.step = 7; d.run.up = { pyre: 1, thrift: 3 }; d.xp = 512; d.best.daily['2026-12-25'] = 900; d.settings.keys.dash = ['KeyE', '']; expect(parseSave(JSON.stringify(d))).toEqual(d); });
  it('falls back on damaged or foreign text', () => { for (const t of [null, '', '{', '[]', '7', '"x"', '{"v":2,"run":{"seed":"x"},"settings":7,"best":null}', '{"v":99}']) expect(parseSave(t)).toEqual(fresh()); const d = parseSave(JSON.stringify({ v: 2, settings: { master: 9, fov: 'wide', keys: { fire: [3] } }, run: { seed: 4, slots: ['snapwick', 'nothing'], step: 2, up: { pyre: 50, unknown: 1 } } })); expect(d.settings.master).toBe(1); expect(d.settings.fov).toBe(defaultSettings().fov); expect(d.settings.keys.fire).toEqual(['Mouse0', '']); expect(d.run?.up).toEqual({ pyre: 1 }); expect(d.run?.slots).toEqual(['snapwick', null]); });
  it('migrates version 1', () => { const o = parseSave(JSON.stringify({ v: 1, xp: 700, regions: 2, best: { endless: 6, endlessScore: 4200 } })); expect(o.v).toBe(2); expect(o.xp).toBe(700); expect(o.best.endless).toBe(6); expect(o.best.endlessScore).toBe(4200); });
});
describe('sound', () => { it('keeps length and loudness of the echo at the rate of the device', () => { const ir = impulse(1.4, 0.5, 3)[0], sum = (d: Float32Array): number => d.reduce((a, v) => a + v, 0); for (const rate of [32000, 44100, 48000, 96000]) { const r = resample(ir, rate); expect(r.length / rate).toBeCloseTo(ir.length / SR, 2); expect(Math.abs(sum(r) / sum(ir) - 1)).toBeLessThan(0.03); } }); });
