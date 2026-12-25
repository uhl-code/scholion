import { Rng } from '../core/rng.ts';
import { BOSSES, CAMPAIGN, UPGRADES, WEAPON_IDS } from '../sim/data.ts';
import type { Difficulty, EncounterDef, EnemyType, UpgradeDef, WeaponId } from '../sim/data.ts';
import type { Tally } from '../sim/state.ts';

export type Mode = 'campaign' | 'endless' | 'daily';
export interface RunState {
  mode: Mode; seed: number; step: number; difficulty: Difficulty; up: Record<string, number>; slots: [WeaponId, WeaponId | null]; score: number; deaths: number; bossDeaths: number; time: number; rerolls: number; offered: number; day?: string;
  kills: number; dark: number; shots: number; hits: number; perfect: number;
  /** Rewards still to be picked before the next encounter. */
  pending: ('weapon' | 'upgrade' | 'start')[]; reroll: number;
}
export const DAILY_LENGTH = 7;
export const upgradeCount = (r: RunState): number => Object.values(r.up).reduce((a, b) => a + b, 0);
export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export function hashText(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

export function newRun(mode: Mode, seed: number, difficulty: Difficulty, level: number, day?: string): RunState {
  const r: RunState = { mode, seed, step: 0, difficulty, up: {}, slots: ['snapwick', null], score: 0, deaths: 0, bossDeaths: 0, time: 0, rerolls: 1 + (level >= 9 ? 1 : 0), offered: 0, kills: 0, dark: 0, shots: 0, hits: 0, perfect: 0, pending: [], reroll: 0 };
  if (day) r.day = day; if (mode !== 'campaign' || level >= 8) r.pending = mode === 'campaign' ? ['start'] : ['weapon', 'start']; return r;
}
const byRegion = (n: number): EncounterDef[] => CAMPAIGN.filter((d) => d.region < n && !d.boss && !d.opening);
/** Which encounter comes at this step. Endless and daily build theirs from the campaign's, harder with every step. */
export function encounterAt(r: RunState, regions = 4): { def: EncounterDef; threat: number; seed: number } | null {
  const seed = (Math.imul(r.seed ^ (r.step * 7919 + 13), 2654435761) >>> 0) || 1;
  if (r.mode === 'campaign') { const def = CAMPAIGN[r.step]; return def ? { def, threat: 1, seed } : null; }
  if (r.mode === 'daily' && r.step >= DAILY_LENGTH) return null;
  const open = r.mode === 'daily' ? 4 : Math.max(1, Math.min(4, regions)), rng = new Rng(r.seed ^ 0x5bd1e995), threat = r.mode === 'daily' ? 0.8 + r.step * 0.11 : 0.75 + r.step * 0.085; let last = '', arena = '', def: EncounterDef | undefined;
  for (let i = 0; i <= r.step; i++) {
    const boss = i % 5 === 4 || (r.mode === 'daily' && i === DAILY_LENGTH - 1); let pool: EncounterDef[];
    if (boss) { pool = CAMPAIGN.filter((d) => d.boss && d.region < open && d.boss !== last); if (!pool.length) pool = CAMPAIGN.filter((d) => d.boss && d.region < open); }
    else pool = [...byRegion(open), ...(open < 2 ? CAMPAIGN.filter((d) => d.opening) : [])].filter((d) => d.type !== last && d.arena !== arena);
    def = pool[rng.int(pool.length)] as EncounterDef; last = def.boss ?? def.type; arena = def.arena;
  }
  if (!def) return null; const extra: EncounterDef['roster'] = []; const more: EnemyType[] = ['moth', 'mirebringer', 'stiller', 'lurker', 'thief', 'chorister', 'warden', 'falselantern']; if (r.step > 3 && !def.boss) { const t = more[new Rng(seed).int(more.length)] as EnemyType; if (!def.roster.some((q) => q.t === t)) extra.push({ t, w: 1.2, max: 2 }); }
  const { opening: _o, weapon: _w, ...rest } = def; void _o; void _w; return { def: { ...rest, roster: [...def.roster, ...extra] }, threat, seed };
}
export const regionOf = (r: RunState): number => (r.mode === 'campaign' ? (CAMPAIGN[Math.min(r.step, CAMPAIGN.length - 1)] as EncounterDef).region : 0);
export const progress = (r: RunState): number => (r.mode === 'campaign' ? (100 * r.step) / CAMPAIGN.length : 0);

/** What may be offered: not yet maxed, unlocked, not the same thing three times. */
export function available(r: RunState, level: number): UpgradeDef[] { return UPGRADES.filter((u) => (r.up[u.id] ?? 0) < u.max && (u.unlock ?? 0) <= level); }
export function offerUpgrades(r: RunState, level: number): string[] {
  const rng = new Rng(hashText(`${r.seed}|${r.step}|${r.offered}|${r.reroll}|u`)), pool = available(r, level), play = pool.filter((u) => u.play), rest = pool.filter((u) => !u.play), out: string[] = [];
  const take = (l: UpgradeDef[]): void => { if (!l.length) return; const u = l.splice(rng.int(l.length), 1)[0]; if (u) out.push(u.id); };
  take(play.length ? play : rest); take(rng.next() < 0.5 && play.length ? play : rest.length ? rest : play); take(rest.length && (upgradeCount(r) > 3 || rng.next() < 0.75) ? rest : play.length ? play : rest);
  for (let i = out.length - 1; i > 0; i--) { const k = rng.int(i + 1), a = out[i] as string; out[i] = out[k] as string; out[k] = a; } return out;
}
export function offerWeapons(r: RunState, def: EncounterDef | null): WeaponId[] { const own = new Set<string>(r.slots.filter((s) => s !== null)); let l = (def?.weapon ?? WEAPON_IDS).filter((w) => !own.has(w)); const rng = new Rng(hashText(`${r.seed}|${r.step}|w`)); l = [...l]; while (l.length > 3) l.splice(rng.int(l.length), 1); return l; }
export function takeUpgrade(r: RunState, id: string): void { r.up[id] = (r.up[id] ?? 0) + 1; r.offered++; r.reroll = 0; r.pending.shift(); }
export function takeWeapon(r: RunState, id: WeaponId | null, slot: 0 | 1): void { if (id) { if (r.slots[1] === null) r.slots[1] = id; else r.slots[slot] = id; } r.pending.shift(); }
/** Books a won encounter and queues its rewards. */
export function wonEncounter(r: RunState, def: EncounterDef, score: number, tally: Tally, time: number, regions: number): void {
  r.score += Math.round(score * (r.difficulty === 'ash' ? 1.5 : r.difficulty === 'ember' ? 0.7 : 1)); r.time += time; addTally(r, tally); r.step++; const more = encounterAt(r, regions) !== null; r.pending = more ? [...((r.mode === 'campaign' && def.weapon) || (r.mode !== 'campaign' && r.step % 3 === 2) ? (['weapon'] as const) : []), 'upgrade' as const] : []; if (def.boss && more) { r.rerolls++; if (r.mode !== 'endless') r.pending.push('upgrade'); }
}
export function addTally(r: RunState, t: Tally): void { r.kills += t.kills; r.dark += t.dark; r.shots += t.shots; r.hits += t.hits; r.perfect += t.perfect; }
export const isBoss = (t: string): boolean => (BOSSES as readonly string[]).includes(t);
