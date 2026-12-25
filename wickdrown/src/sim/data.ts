/** Everything tunable: enemies, weapons, upgrades, difficulty. Text lives in the i18n catalogues under the same ids. */
export type EnemyType = 'husk' | 'stiller' | 'moth' | 'chorister' | 'lurker' | 'warden' | 'mirebringer' | 'thief' | 'falselantern' | 'shepherd'
  | 'tidewright' | 'cantor' | 'index' | 'quench';
/** Hit sphere in the enemy's own frame (z forward). `weak` multiplies damage. */
export interface Part { x: number; y: number; z: number; r: number; weak?: number }
export interface EnemyDef {
  hp: number; speed: number; radius: number; height: number; fly?: number; dmg: number; windup: number; range: number; embers: number; threat: number; heavy: number; turn: number; parts: Part[]; score: number; rise: number;
}
export const ENEMIES: Record<EnemyType, EnemyDef> = {
  husk: { hp: 58, speed: 3, radius: 0.42, height: 1.75, dmg: 13, windup: 0.64, range: 2.1, embers: 3, threat: 1, heavy: 1, turn: 7, score: 10, rise: 1.3, parts: [{ x: 0, y: 0.95, z: 0, r: 0.5 }, { x: 0, y: 0.4, z: 0, r: 0.4 }, { x: 0, y: 1.55, z: 0.12, r: 0.29, weak: 2 }] },
  stiller: { hp: 80, speed: 7.6, radius: 0.42, height: 2.15, dmg: 22, windup: 0.6, range: 1.8, embers: 4, threat: 2, heavy: 2.5, turn: 30, score: 25, rise: 1.2, parts: [{ x: 0, y: 1.3, z: 0, r: 0.45 }, { x: 0, y: 0.6, z: 0, r: 0.38 }, { x: 0, y: 1.98, z: 0.05, r: 0.27, weak: 2 }] },
  moth: { hp: 8, speed: 6.2, radius: 0.35, height: 0.5, fly: 2.3, dmg: 5, windup: 0.55, range: 7, embers: 1, threat: 0.35, heavy: 0.4, turn: 6, score: 4, rise: 0.6, parts: [{ x: 0, y: 0, z: 0, r: 0.42 }] },
  chorister: { hp: 95, speed: 0, radius: 0.55, height: 2.5, dmg: 6, windup: 1, range: 3.4, embers: 6, threat: 3, heavy: 99, turn: 2, score: 40, rise: 1.4, parts: [{ x: 0, y: 1.1, z: 0, r: 0.62 }, { x: 0, y: 0.45, z: 0, r: 0.6 }, { x: 0, y: 2.05, z: 0.2, r: 0.4, weak: 2.2 }] },
  lurker: { hp: 58, speed: 6.5, radius: 0.5, height: 0.8, dmg: 16, windup: 0.85, range: 13, embers: 4, threat: 2, heavy: 1, turn: 8, score: 25, rise: 0.4, parts: [{ x: 0, y: 0.4, z: -0.15, r: 0.5 }, { x: 0, y: 0.45, z: 0.5, r: 0.3, weak: 2 }] },
  warden: { hp: 150, speed: 2.1, radius: 0.62, height: 2.3, dmg: 24, windup: 0.9, range: 2.7, embers: 8, threat: 4, heavy: 3, turn: 1.7, score: 50, rise: 1.5, parts: [{ x: 0, y: 1.25, z: 0, r: 0.6 }, { x: 0, y: 0.55, z: 0, r: 0.5 }, { x: 0, y: 1.5, z: -0.55, r: 0.36, weak: 3 }] },
  mirebringer: { hp: 85, speed: 2.9, radius: 0.55, height: 2, dmg: 9, windup: 1, range: 19, embers: 5, threat: 3, heavy: 1.6, turn: 4, score: 35, rise: 1.4, parts: [{ x: 0, y: 0.8, z: -0.05, r: 0.62 }, { x: 0, y: 1.6, z: 0.2, r: 0.34, weak: 2 }] },
  thief: { hp: 34, speed: 7.9, radius: 0.34, height: 1.2, dmg: 4, windup: 0.45, range: 1.6, embers: 2, threat: 1.5, heavy: 0.7, turn: 12, score: 30, rise: 0.8, parts: [{ x: 0, y: 0.6, z: 0, r: 0.48 }, { x: 0, y: 1.05, z: 0.1, r: 0.28, weak: 1.6 }] },
  falselantern: { hp: 70, speed: 4.4, radius: 0.45, height: 1.3, dmg: 24, windup: 0.6, range: 2.3, embers: 7, threat: 2, heavy: 1.4, turn: 8, score: 35, rise: 0.1, parts: [{ x: 0, y: 0.7, z: 0, r: 0.52 }, { x: 0, y: 1.1, z: 0, r: 0.34, weak: 1.8 }] },
  shepherd: { hp: 430, speed: 2.4, radius: 1.1, height: 3.1, dmg: 34, windup: 1.25, range: 20, embers: 16, threat: 9, heavy: 20, turn: 1.6, score: 150, rise: 1.8, parts: [{ x: 0, y: 1.8, z: -0.2, r: 1.15 }, { x: 0, y: 0.8, z: -0.3, r: 0.85 }, { x: 0, y: 1.25, z: 0.95, r: 0.5, weak: 2 }] },
  tidewright: { hp: 5200, speed: 3.4, radius: 1.3, height: 6.4, dmg: 24, windup: 1, range: 9, embers: 0, threat: 0, heavy: 99, turn: 1.4, score: 1000, rise: 3, parts: [{ x: 0, y: 5, z: 0, r: 1.25 }, { x: 0, y: 5.6, z: 1.6, r: 0.6 }, { x: 0, y: 6.4, z: 2.9, r: 0.62, weak: 2.4 }] },
  cantor: { hp: 8000, speed: 2.4, radius: 1.6, height: 6.5, fly: 0, dmg: 22, windup: 1.1, range: 30, embers: 0, threat: 0, heavy: 99, turn: 1.2, score: 1400, rise: 3, parts: [{ x: 0, y: 3.2, z: 0, r: 1.7 }, { x: 0, y: 5.4, z: 0.4, r: 0.9, weak: 1.8 }] },
  index: { hp: 15000, speed: 5.4, radius: 1.3, height: 4, dmg: 22, windup: 1, range: 12, embers: 0, threat: 0, heavy: 99, turn: 2.6, score: 1800, rise: 3, parts: [{ x: 0, y: 2.1, z: 0, r: 1.25 }, { x: 0, y: 2.6, z: 1.2, r: 0.62, weak: 2 }] },
  quench: { hp: 5400, speed: 0, radius: 4.5, height: 31, dmg: 28, windup: 1.3, range: 60, embers: 0, threat: 0, heavy: 99, turn: 0.6, score: 3000, rise: 4, parts: [{ x: 0, y: 10.5, z: 1.9, r: 2.5, weak: 1 }] },
};
export const BOSSES: readonly EnemyType[] = ['tidewright', 'cantor', 'index', 'quench'];

export type WeaponId = 'snapwick' | 'scattercoal' | 'burningglass' | 'tinderfork' | 'flarepot' | 'longmatch';
export interface WeaponDef { cost: number; rate: number; dmg: number; pellets: number; spread: number; range: number; recoil: number; shake: number; auto: boolean; mode: 'hit' | 'beam' | 'arc' | 'lob' | 'charge'; knock: number }
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  snapwick: { cost: 2.6, rate: 4.6, dmg: 15, pellets: 1, spread: 0.004, range: 70, recoil: 0.5, shake: 0.12, auto: true, mode: 'hit', knock: 1.2 },
  scattercoal: { cost: 10, rate: 1.25, dmg: 8.5, pellets: 10, spread: 0.075, range: 22, recoil: 1.6, shake: 0.5, auto: true, mode: 'hit', knock: 1.1 },
  burningglass: { cost: 13, rate: 20, dmg: 3, pellets: 1, spread: 0, range: 34, recoil: 0.05, shake: 0.03, auto: true, mode: 'beam', knock: 0.1 },
  tinderfork: { cost: 6.5, rate: 2.2, dmg: 20, pellets: 1, spread: 0, range: 24, recoil: 0.8, shake: 0.22, auto: true, mode: 'arc', knock: 0.8 },
  flarepot: { cost: 13, rate: 0.95, dmg: 52, pellets: 1, spread: 0, range: 40, recoil: 1.2, shake: 0.35, auto: true, mode: 'lob', knock: 5 },
  longmatch: { cost: 15, rate: 1.4, dmg: 96, pellets: 1, spread: 0, range: 90, recoil: 2, shake: 0.6, auto: false, mode: 'charge', knock: 4 },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

export interface UpgradeDef { id: string; max: number; play: boolean; icon: string; unlock?: number; needs?: string }
/** `play` marks upgrades that change how the game is played; the others change numbers. */
export const UPGRADES: readonly UpgradeDef[] = [
  { id: 'ashstep', max: 1, play: true, icon: 'dash' }, { id: 'emberhalo', max: 2, play: true, icon: 'orbit' }, { id: 'nightwell', max: 1, play: true, icon: 'moon' },
  { id: 'pyre', max: 1, play: true, icon: 'burst' }, { id: 'echo', max: 1, play: true, icon: 'double' }, { id: 'mirrorstep', max: 1, play: true, icon: 'mirror' },
  { id: 'stormwick', max: 2, play: true, icon: 'bolt' }, { id: 'fallingstar', max: 1, play: true, icon: 'fall', unlock: 2 }, { id: 'tamemoth', max: 2, play: true, icon: 'moth', unlock: 3 },
  { id: 'wickthief', max: 1, play: true, icon: 'eye' }, { id: 'afterglow', max: 1, play: true, icon: 'decoy', unlock: 4 }, { id: 'ricochet', max: 1, play: true, icon: 'bounce', unlock: 5 },
  { id: 'cindertrail', max: 1, play: true, icon: 'trail', unlock: 6 }, { id: 'coldburn', max: 1, play: true, icon: 'frost' }, { id: 'lastember', max: 1, play: true, icon: 'heart', unlock: 7 },
  { id: 'twinstep', max: 1, play: true, icon: 'dash2' }, { id: 'glide', max: 1, play: true, icon: 'wing' }, { id: 'undertow', max: 1, play: true, icon: 'pull' },
  { id: 'reservoir', max: 2, play: false, icon: 'flask' }, { id: 'swiftwick', max: 3, play: false, icon: 'speed' }, { id: 'keeneye', max: 2, play: false, icon: 'target' },
  { id: 'thrift', max: 3, play: false, icon: 'drop' }, { id: 'thickglass', max: 3, play: false, icon: 'shield' }, { id: 'longreach', max: 2, play: false, icon: 'magnet' },
  { id: 'richash', max: 3, play: false, icon: 'ember' }, { id: 'fleet', max: 2, play: false, icon: 'boot' }, { id: 'quickstep', max: 2, play: false, icon: 'clock' },
  { id: 'warmhands', max: 2, play: false, icon: 'hand' }, { id: 'darkhunter', max: 2, play: false, icon: 'moon2' }, { id: 'radiance', max: 2, play: false, icon: 'sun' },
  { id: 'wideflare', max: 2, play: false, icon: 'ring' }, { id: 'thinflare', max: 2, play: false, icon: 'flare' }, { id: 'slowburn', max: 2, play: false, icon: 'fire' }, { id: 'stubborn', max: 2, play: false, icon: 'wick' },
];

export type Difficulty = 'ember' | 'flame' | 'ash';
export const DIFFICULTY: Record<Difficulty, { dmg: number; tokens: number; windup: number; count: number; ember: number }> = {
  ember: { dmg: 0.55, tokens: 1, windup: 1.25, count: 0.8, ember: 1.25 },
  flame: { dmg: 1, tokens: 2, windup: 1, count: 1, ember: 1 },
  ash: { dmg: 1.6, tokens: 4, windup: 0.76, count: 1.35, ember: 0.8 },
};

export const DARK = 30, BRIGHT = 70;
export const PLAYER = { speed: 7, accel: 70, air: 26, jump: 7.4, gravity: 21, radius: 0.38, height: 1.72, eye: 1.58, dashSpeed: 20, dashTime: 0.19, dashCool: 1.15, iframes: 0.3, coyote: 0.11, buffer: 0.13, hp: 100 };

export type EncounterType = 'waves' | 'kindle' | 'hold' | 'flee' | 'hunt' | 'escort' | 'blackout' | 'cross' | 'heist' | 'boss';
export interface RosterItem { t: EnemyType; w: number; max?: number }
export interface EncounterDef { id: string; region: number; type: EncounterType; arena: string; roster: RosterItem[]; alive: number; count: number; opening?: boolean; boss?: EnemyType; weapon?: WeaponId[]; beam?: boolean; lowGravity?: boolean; time?: number }
export const CAMPAIGN: readonly EncounterDef[] = [
  { id: 'v1', region: 0, type: 'waves', arena: 'v_square', opening: true, alive: 9, count: 60, roster: [{ t: 'husk', w: 5 }, { t: 'moth', w: 2, max: 6 }], weapon: ['scattercoal', 'tinderfork'] },
  { id: 'v2', region: 0, type: 'kindle', arena: 'v_weir', alive: 10, count: 3, roster: [{ t: 'husk', w: 5 }, { t: 'moth', w: 3, max: 6 }, { t: 'mirebringer', w: 1.4, max: 2 }] },
  { id: 'v3', region: 0, type: 'hold', arena: 'v_chapel', alive: 11, count: 1, time: 100, roster: [{ t: 'husk', w: 5 }, { t: 'stiller', w: 1.6, max: 2 }, { t: 'moth', w: 2, max: 5 }] },
  { id: 'v4', region: 0, type: 'flee', arena: 'v_canal', alive: 9, count: 1, roster: [{ t: 'husk', w: 4 }, { t: 'moth', w: 1 }] },
  { id: 'v5', region: 0, type: 'boss', arena: 'v_harbour', alive: 4, count: 1, boss: 'tidewright', roster: [{ t: 'husk', w: 4 }, { t: 'moth', w: 2, max: 4 }], weapon: ['burningglass', 'flarepot', 'scattercoal', 'tinderfork'] },
  { id: 'c1', region: 1, type: 'hunt', arena: 'c_nave', alive: 12, count: 5, roster: [{ t: 'husk', w: 6 }, { t: 'warden', w: 1, max: 1 }] },
  { id: 'c2', region: 1, type: 'escort', arena: 'c_procession', alive: 12, count: 1, roster: [{ t: 'husk', w: 5 }, { t: 'warden', w: 1, max: 2 }, { t: 'moth', w: 3, max: 6 }] },
  { id: 'c3', region: 1, type: 'blackout', arena: 'c_crypt', alive: 6, count: 5, roster: [{ t: 'stiller', w: 3, max: 3 }, { t: 'lurker', w: 2, max: 2 }] },
  { id: 'c4', region: 1, type: 'hold', arena: 'c_tower', alive: 13, count: 3, time: 30, roster: [{ t: 'husk', w: 5 }, { t: 'chorister', w: 1, max: 1 }, { t: 'warden', w: 0.7, max: 1 }, { t: 'moth', w: 2, max: 5 }] },
  { id: 'c5', region: 1, type: 'boss', arena: 'c_choir', alive: 5, count: 1, boss: 'cantor', roster: [{ t: 'husk', w: 4 }, { t: 'moth', w: 1, max: 4 }], weapon: ['longmatch', 'burningglass', 'flarepot'] },
  { id: 'a1', region: 2, type: 'cross', arena: 'a_bridges', alive: 10, count: 3, roster: [{ t: 'husk', w: 3 }, { t: 'moth', w: 2, max: 6 }, { t: 'mirebringer', w: 1.5, max: 2 }] },
  { id: 'a2', region: 2, type: 'kindle', arena: 'a_stacks', alive: 13, count: 4, roster: [{ t: 'husk', w: 4 }, { t: 'lurker', w: 2, max: 3 }, { t: 'stiller', w: 1.5, max: 2 }, { t: 'falselantern', w: 0.9, max: 1 }] },
  { id: 'a3', region: 2, type: 'heist', arena: 'a_reading', alive: 13, count: 12, roster: [{ t: 'husk', w: 5 }, { t: 'lurker', w: 1.5, max: 2 }] },
  { id: 'a4', region: 2, type: 'waves', arena: 'a_vault', alive: 15, count: 85, roster: [{ t: 'husk', w: 4 }, { t: 'thief', w: 1, max: 1 }, { t: 'warden', w: 1, max: 2 }, { t: 'chorister', w: 0.8, max: 1 }, { t: 'mirebringer', w: 1, max: 2 }, { t: 'shepherd', w: 0.5, max: 1 }, { t: 'falselantern', w: 0.8, max: 1 }] },
  { id: 'a5', region: 2, type: 'boss', arena: 'a_heart', alive: 4, count: 1, boss: 'index', roster: [{ t: 'husk', w: 4 }, { t: 'moth', w: 2, max: 4 }], weapon: ['longmatch', 'flarepot', 'tinderfork', 'scattercoal', 'burningglass'] },
  { id: 'l1', region: 3, type: 'flee', arena: 'l_stair', alive: 10, count: 1, roster: [{ t: 'husk', w: 4 }, { t: 'lurker', w: 1, max: 2 }] },
  { id: 'l2', region: 3, type: 'escort', arena: 'l_shore', alive: 14, count: 1, beam: true, roster: [{ t: 'husk', w: 4 }, { t: 'mirebringer', w: 1.2, max: 2 }, { t: 'thief', w: 0.7, max: 1 }, { t: 'shepherd', w: 0.6, max: 1 }, { t: 'moth', w: 2, max: 6 }] },
  { id: 'l3', region: 3, type: 'cross', arena: 'l_causeway', alive: 12, count: 3, lowGravity: true, roster: [{ t: 'husk', w: 3 }, { t: 'moth', w: 2, max: 6 }, { t: 'stiller', w: 1.4, max: 2 }, { t: 'mirebringer', w: 1, max: 2 }, { t: 'falselantern', w: 0.7, max: 1 }] },
  { id: 'l4', region: 3, type: 'hold', arena: 'l_lens', alive: 14, count: 3, time: 32, beam: true, roster: [{ t: 'husk', w: 4 }, { t: 'warden', w: 1.2, max: 2 }, { t: 'chorister', w: 1, max: 1 }, { t: 'lurker', w: 1, max: 2 }, { t: 'shepherd', w: 0.6, max: 1 }] },
  { id: 'l5', region: 3, type: 'boss', arena: 'l_crown', alive: 5, count: 1, boss: 'quench', beam: true, roster: [{ t: 'husk', w: 4 }, { t: 'moth', w: 2, max: 4 }] },
];
