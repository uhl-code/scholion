import { UPGRADES } from '../sim/data.ts';
import type { EncounterDef } from '../sim/data.ts';
import type { Tally } from '../sim/state.ts';
import type { RunState } from './run.ts';
import { upgradeCount } from './run.ts';
import type { SaveData } from './save.ts';

export const DEEDS = ['firstlight', 'tidewright', 'cantor', 'index', 'quench', 'untouched', 'bossfirst', 'perfect', 'dark100', 'baited', 'thieves', 'bells', 'build', 'arsenal', 'endless10', 'daily', 'ash'] as const;
export type Deed = (typeof DEEDS)[number];
/** Kindling needed for each level; levels unlock upgrades, later a head start. */
export const LEVELS = [0, 400, 1000, 1900, 3200, 5000, 7400, 10500, 14500] as const;
export const levelOf = (xp: number): number => { let l = 0; for (const v of LEVELS) if (xp >= v) l++; return l; };
export const levelSpan = (xp: number): { level: number; from: number; to: number | null } => { const l = levelOf(xp); return { level: l, from: LEVELS[l - 1] ?? 0, to: LEVELS[l] ?? null }; };
/** Text key of what a level unlocks. */
export function unlockAt(level: number): string | null { const u = UPGRADES.find((q) => q.unlock === level); return u ? `up.${u.id}` : level === 8 ? 'unlock.start' : level === 9 ? 'unlock.reroll' : null; }

/** Books the end of an encounter and returns the deeds that are new. */
export function book(d: SaveData, r: RunState, def: EncounterDef, t: Tally, won: boolean, score: number, finished: boolean): { deeds: Deed[]; gain: number; levels: number[] } {
  const c = d.count; c.dark += t.dark; c.bells += t.bells; c.thieves += t.thieves; c.perfect += t.perfect; c.kills += t.kills; const before = levelOf(d.xp), gain = Math.round(score * (won ? 0.5 : 0.15)); d.xp += gain; const after = levelOf(d.xp), out: Deed[] = [];
  const give = (id: Deed, ok: boolean): void => { if (ok && !d.deeds[id]) { d.deeds[id] = 1; out.push(id); } };
  give('firstlight', won && def.opening === true); if (def.boss) { give(def.boss as Deed, won); give('bossfirst', won && r.bossDeaths === 0); } give('untouched', won && t.damage === 0 && !def.opening); give('perfect', c.perfect >= 25); give('dark100', c.dark >= 100); give('baited', t.baited > 0); give('thieves', c.thieves >= 8); give('bells', c.bells >= 3); give('build', upgradeCount(r) >= 12); give('arsenal', d.fired.length >= 6); give('endless10', won && r.mode === 'endless' && r.step >= 10); give('daily', won && finished && r.mode === 'daily'); give('ash', won && finished && r.mode === 'campaign' && r.difficulty === 'ash');
  const levels: number[] = []; for (let l = before + 1; l <= after; l++) levels.push(l); return { deeds: out, gain, levels };
}
