import { LEVELS } from '../render/levels.ts';
import type { Preset } from '../render/levels.ts';
import type { Difficulty } from '../sim/data.ts';
import { DIFFICULTY, WEAPONS, UPGRADES, CAMPAIGN } from '../sim/data.ts';
import type { Lang } from './i18n.ts';
import type { RunState } from './run.ts';
import type { Sdk } from './sdk.ts';

export type Action = 'fwd' | 'back' | 'left' | 'right' | 'fire' | 'flare' | 'dash' | 'jump' | 'swap' | 'pause';
export const ACTIONS: readonly Action[] = ['fwd', 'back', 'left', 'right', 'fire', 'flare', 'dash', 'jump', 'swap', 'pause'];
export const DEFAULT_KEYS: Record<Action, [string, string]> = { fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], fire: ['Mouse0', ''], flare: ['Mouse2', 'KeyF'], dash: ['ShiftLeft', 'ShiftRight'], jump: ['Space', ''], swap: ['KeyQ', 'Wheel'], pause: ['KeyP', 'Tab'] };
export type TouchButton = 'fire' | 'dash' | 'jump' | 'flare' | 'swap';
/** Settings that belong to the player, not to a journey. */
export interface Settings { lang: Lang | 'auto'; sens: number; touchSens: number; invert: boolean; fov: number; quality: 'auto' | Preset; /** Resolution from 0.5 to 1, frames per second (0: as many as the screen shows), counter in the corner. */ res: number; cap: 0 | 30 | 60; fps: boolean; shake: number; bob: number; flashes: boolean; master: number; music: number; sfx: number; autofire: boolean; assist: number; brightness: number; subs: boolean; difficulty: Difficulty; keys: Record<Action, [string, string]>; buttons: Record<TouchButton, [number, number]> }
/** Button centres: distance from the right and bottom edge in pixels at a 390 px high screen. */
export const DEFAULT_BUTTONS: Record<TouchButton, [number, number]> = { fire: [92, 92], dash: [186, 62], jump: [66, 184], flare: [160, 158], swap: [44, 262] };
export const defaultSettings = (): Settings => ({ lang: 'auto', sens: 1, touchSens: 1, invert: false, fov: 80, quality: 'auto', res: 1, cap: 0, fps: false, shake: 1, bob: 1, flashes: false, master: 0.8, music: 0.7, sfx: 0.9, autofire: true, assist: 0.7, brightness: 1, subs: false, difficulty: 'flame', keys: structuredClone(DEFAULT_KEYS), buttons: structuredClone(DEFAULT_BUTTONS) });

export interface SaveData {
  v: 2; stamp: number; settings: Settings; run: RunState | null; endless: RunState | null;
  /** Regions finished at least once. */
  regions: number; wins: number; xp: number; deeds: Record<string, number>; count: { dark: number; bells: number; thieves: number; perfect: number; kills: number }; fired: string[]; /** What the hints have explained and the player has done. */ known: Record<string, number>; best: { endless: number; endlessScore: number; daily: Record<string, number>; campaign: number; campaignTime: number }; /** What Automatic has found out: the level, one that was too much, and for which device. */ tier: '' | Preset; top: '' | Preset; rig: string;
}
export const KEY = 'wickdrown';
export const fresh = (): SaveData => ({ v: 2, stamp: 0, settings: defaultSettings(), run: null, endless: null, regions: 0, wins: 0, xp: 0, deeds: {}, count: { dark: 0, bells: 0, thieves: 0, perfect: 0, kills: 0 }, fired: [], known: {}, best: { endless: 0, endlessScore: 0, daily: {}, campaign: 0, campaignTime: 0 }, tier: '', top: '', rig: '' });

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const n = (v: unknown, d: number, lo = 0, hi = 1e12): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const b = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const one = <T extends string>(v: unknown, l: readonly T[], d: T): T => (l.includes(v as T) ? (v as T) : d);
const nums = (v: unknown): Record<string, number> => Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));

/** Steps from one version of the format to the next. */
const MIGRATE: Record<number, (o: Record<string, unknown>) => Record<string, unknown>> = {
  // Version 1 kept a single best score for endless.
  1: (o) => ({ ...o, v: 2, best: { ...obj(o['best']), endlessScore: n(obj(o['best'])['endlessScore'], 0) } }),
};
function readRun(v: unknown): RunState | null {
  const o = obj(v), slots = Array.isArray(o['slots']) ? (o['slots'] as unknown[]) : []; if (typeof o['seed'] !== 'number' || !(String(slots[0]) in WEAPONS)) return null; const mode = one(o['mode'], ['campaign', 'endless', 'daily'] as const, 'campaign'); const step = Math.floor(n(o['step'], 0)); if (mode === 'campaign' && step >= CAMPAIGN.length) return null;
  const up: Record<string, number> = {}; for (const [k, c] of Object.entries(nums(o['up']))) { const u = UPGRADES.find((q) => q.id === k); if (u && c > 0) up[k] = Math.min(u.max, Math.floor(c)); }
  const r: RunState = { mode, seed: o['seed'] >>> 0, step, difficulty: one(o['difficulty'], Object.keys(DIFFICULTY) as Difficulty[], 'flame'), up, slots: [slots[0] as RunState['slots'][0], String(slots[1]) in WEAPONS ? (slots[1] as RunState['slots'][1]) : null], score: n(o['score'], 0), deaths: n(o['deaths'], 0), bossDeaths: n(o['bossDeaths'], 0), time: n(o['time'], 0), rerolls: n(o['rerolls'], 0, 0, 99), offered: n(o['offered'], 0), kills: n(o['kills'], 0), dark: n(o['dark'], 0), shots: n(o['shots'], 0), hits: n(o['hits'], 0), perfect: n(o['perfect'], 0), pending: (Array.isArray(o['pending']) ? o['pending'] : []).filter((q): q is RunState['pending'][number] => q === 'weapon' || q === 'upgrade' || q === 'start').slice(0, 4), reroll: n(o['reroll'], 0) }; if (typeof o['day'] === 'string') r.day = o['day']; return r;
}
/** Reads any stored text; whatever is missing or damaged falls back to a default instead of failing. */
export function parseSave(text: string | null): SaveData {
  const d = fresh(); if (!text) return d; let o: Record<string, unknown>; try { o = obj(JSON.parse(text)); } catch { return d; } for (let v = n(o['v'], 1); v < d.v; v++) { const m = MIGRATE[v]; if (m) o = m(o); }
  const s = obj(o['settings']), k = obj(s['keys']), t = obj(s['buttons']), D = d.settings, S = d.settings; S.lang = one(s['lang'], ['auto', 'en', 'de'] as const, D.lang); S.sens = n(s['sens'], D.sens, 0.1, 5); S.touchSens = n(s['touchSens'], D.touchSens, 0.1, 5); S.invert = b(s['invert'], D.invert); S.fov = n(s['fov'], D.fov, 60, 110); S.quality = one(s['quality'], ['auto', ...LEVELS] as const, D.quality); S.res = n(s['res'], D.res, 0.5, 1); S.cap = ([0, 30, 60] as const).find((v) => v === s['cap']) ?? D.cap; S.fps = b(s['fps'], D.fps); S.shake = n(s['shake'], D.shake, 0, 1.5); S.bob = n(s['bob'], D.bob, 0, 1.5); S.flashes = b(s['flashes'], D.flashes); S.master = n(s['master'], D.master, 0, 1); S.music = n(s['music'], D.music, 0, 1); S.sfx = n(s['sfx'], D.sfx, 0, 1); S.autofire = b(s['autofire'], D.autofire); S.assist = n(s['assist'], D.assist, 0, 1); S.brightness = n(s['brightness'], D.brightness, 0.6, 1.6); S.subs = b(s['subs'], D.subs); S.difficulty = one(s['difficulty'], Object.keys(DIFFICULTY) as Difficulty[], D.difficulty);
  for (const a of ACTIONS) { const q = k[a]; if (Array.isArray(q) && typeof q[0] === 'string') S.keys[a] = [q[0], typeof q[1] === 'string' ? q[1] : '']; } for (const a of Object.keys(DEFAULT_BUTTONS) as TouchButton[]) { const q = t[a]; if (Array.isArray(q)) S.buttons[a] = [n(q[0], DEFAULT_BUTTONS[a][0], 20, 2000), n(q[1], DEFAULT_BUTTONS[a][1], 20, 2000)]; }
  d.stamp = n(o['stamp'], 0); d.run = readRun(o['run']); d.endless = readRun(o['endless']); d.regions = n(o['regions'], 0, 0, 4); d.wins = n(o['wins'], 0); d.xp = n(o['xp'], 0); d.deeds = nums(o['deeds']); const c = obj(o['count']); for (const q of Object.keys(d.count) as (keyof SaveData['count'])[]) d.count[q] = n(c[q], 0); d.fired = (Array.isArray(o['fired']) ? o['fired'] : []).filter((q): q is string => typeof q === 'string' && q in WEAPONS); d.known = nums(o['known']); const e = obj(o['best']); d.best = { endless: n(e['endless'], 0), endlessScore: n(e['endlessScore'], 0), daily: nums(e['daily']), campaign: n(e['campaign'], 0), campaignTime: n(e['campaignTime'], 0) }; d.tier = one(o['tier'], ['', ...LEVELS] as const, ''); d.top = one(o['top'], ['', ...LEVELS] as const, ''); d.rig = typeof o['rig'] === 'string' ? o['rig'].slice(0, 16) : ''; return d;
}
export class Store {
  data: SaveData = fresh(); private sdk: Sdk; private timer = 0;
  constructor(sdk: Sdk) { this.sdk = sdk; }
  load(): void { this.data = parseSave(this.sdk.getItem(KEY)); }
  /** The platform answered after the game had started: keep whichever save is newer. */
  late(): boolean { const o = parseSave(this.sdk.getItem(KEY)); if (o.stamp > this.data.stamp) { this.data = o; return true; } this.now(); return false; }
  now(): void { clearTimeout(this.timer); this.timer = 0; this.data.stamp = Date.now(); const day = Object.keys(this.data.best.daily).sort(); while (day.length > 40) delete this.data.best.daily[day.shift() as string]; this.sdk.setItem(KEY, JSON.stringify(this.data)); }
  soon(): void { if (!this.timer) this.timer = window.setTimeout(() => { this.now(); }, 600); }
}
