import { clamp, sat } from '../core/math.ts';
import { BOSSES } from '../sim/data.ts';
import type { Sim } from '../sim/sim.ts';
import { St } from '../sim/state.ts';
import type { SimEvent } from '../sim/state.ts';
import type { AudioEngine } from './engine.ts';

const WIND: Record<string, [string, number]> = { husk: ['huskWind', 0.95], stiller: ['stillerWind', 1], moth: ['moth', 1], lurker: ['lurkerWind', 1.1], warden: ['warden', 1], mirebringer: ['mire', 0.95], chorister: ['stillerWind', 0.6], shepherd: ['shepRoar', 1.1], falselantern: ['moth', 1], tidewright: ['tideWind', 1.2], cantor: ['cantorCall', 0.8], index: ['indexCall', 0.8], quench: ['quenchCall', 0.9], bellfall: ['bell', 0.5] };
const CALL: Record<string, string> = { tidewright: 'tideRoar', cantor: 'cantorCall', index: 'indexCall', quench: 'quenchCall' };
const CAP: Record<string, string> = { stiller: 'cap.stiller', lurker: 'cap.lurker', shepherd: 'cap.shepherd', index: 'cap.index', moth: 'cap.moth', thief: 'cap.thief' };

/** Turns what happens in the simulation into sound. */
export class Cues {
  private a: AudioEngine; private run = 0; private runT = 0; private heart = 0; private chase = 0; private mothT = 0; private giggle = 0; private bellT = 0; ground: 'stone' | 'wood' = 'stone'; caption: (key: string, x: number, z: number) => void = () => undefined;
  constructor(a: AudioEngine) { this.a = a; }
  event(e: SimEvent, sim: Sim): void {
    const A = this.a, at = { x: e.x, y: e.y, z: e.z }, p = sim.player, d = Math.hypot(e.x - p.p.x, e.z - p.p.z);
    switch (e.k) {
      case 'fire': A.play(e.s, { gain: e.s === 'spark' ? 0.5 : e.b ? 0.78 : 0.9, rate: e.b ? 0.9 : 1, pri: 3, wet: 1.5 }); break;
      case 'impact': if (e.a !== 2) A.play('impact', { ...at, gain: 0.5, pri: 0 }); break;
      case 'arc': A.play('impact', { ...at, gain: 0.3, rate: 1.6, pri: 0 }); break;
      case 'hit': if (e.b) A.play('weak', { gain: 0.42, pri: 2, wet: 0.3 }); else A.play('hit', { gain: e.s === 'burningglass' ? 0.16 : 0.4, pri: 1, wet: 0.2 }); break;
      case 'block': A.play('block', { ...at, gain: 0.8, pri: 2 }); break;
      case 'kill': A.play('kill', { ...at, gain: e.s === 'moth' ? 0.5 : 1, rate: e.s === 'moth' ? 1.5 : e.b > 3 ? 0.62 : 1, pri: 3 }); if (CALL[e.s]) { A.play(CALL[e.s] as string, { ...at, gain: 1.2, rate: 0.72, pri: 9, range: 90 }); A.play('beacon', { gain: 0.7, delay: 1.2, pri: 9 }); } break;
      case 'ignite': A.play('ignite', { ...at, gain: 0.55 }); break;
      case 'burst': A.play('burst', { ...at, gain: clamp(0.4 + e.a * 0.14, 0.4, 1), rate: e.a > 3 ? 0.9 : 1.15, pri: 3, range: 50 }); break;
      case 'flare': A.play('flare', { gain: 0.95, pri: 5 }); A.dip(0.5, 0.5); break;
      case 'spawn': if (e.s === 'moth') { A.play('moth', { ...at, gain: 0.5 }); } else A.play('spawn', { ...at, gain: 0.95, pri: 4, range: 40 }); break;
      case 'notice': A.play(e.s === 'thief' ? 'thief' : 'notice', { ...at, gain: 0.7, pri: 3 }); break;
      case 'windup': { const w = WIND[e.s]; if (!w) break; const hid = e.b === 1; A.play(w[0], { ...at, gain: w[1] * (hid ? 1.45 : 1), pri: hid ? 8 : 5, range: 46 }); if (hid) { A.dip(0.45, 0.35); if (CAP[e.s]) this.caption(CAP[e.s] as string, e.x, e.z); } break; }
      case 'strike': if (e.s === 'husk' || e.s === 'warden' || e.s === 'index' || e.s === 'lurker') A.play(e.s === 'lurker' ? 'huskHit' : 'swing', { ...at, gain: 0.9, rate: e.s === 'warden' || e.s === 'index' ? 0.72 : 1, pri: 4 }); else if (e.s === 'mirebringer') A.play('gob', { ...at, pri: 4 }); else if (e.s === 'moth') A.play('moth', { ...at, rate: 1.3, pri: 3 }); else if (e.s === 'tidewright') { A.play('crash', { ...at, pri: 7, range: 60 }); if (sim.water > e.y - 1.5) A.play('splash', { ...at, gain: 1, pri: 5 }); } else if (e.s === 'cantor') A.play('bell', { ...at, gain: 0.9, pri: 7, range: 60 }); else if (e.s === 'note' || e.s === 'verse' || e.s === 'chorister') A.play('chime', { ...at, rate: 0.6, gain: 0.7, pri: 4 }); else if (e.s === 'page') A.play('paper', { ...at, gain: 0.6 }); else if (e.s === 'inhale') A.play('spawn', { ...at, gain: 1.2, rate: 0.5, pri: 7, range: 80 }); else if (e.s === 'quench') { A.play('crash', { ...at, gain: 1.1, rate: 0.75, pri: 8, range: 80 }); } break;
      case 'ember': if (this.runT <= 0) this.run = 0; A.note('ember', this.run, { gain: 0.34, wet: 0.5 }); this.run = Math.min(7, this.run + 1); this.runT = 1.3; break;
      case 'hurt': A.play('hurt', { gain: clamp(0.5 + e.a / 50, 0.5, 1), pri: 9 }); A.dip(0.4, 0.3); break;
      case 'death': A.stopLoops(); A.play('death', { gain: 1, pri: 10 }); break;
      case 'lastember': A.play('beacon', { gain: 0.8, pri: 9, rate: 1.3 }); break;
      case 'halo': A.play('halo', { gain: 0.8, pri: 6 }); break; case 'haloup': A.play('haloup', { gain: 0.5 }); break;
      case 'land': A.play('land', { gain: clamp(e.a * 0.07, 0.12, 0.8) }); break; case 'jump': A.play('jump', { gain: 0.35 }); break; case 'slamstart': A.play('dash', { gain: 0.8, rate: 0.7 }); break; case 'dash': A.play('dash', { gain: 0.65, pri: 3 }); break; case 'dashready': A.play('ready', { gain: 0.25 }); break;
      case 'step': A.play(this.ground, { gain: 0.34, wet: 1.2 }); break; case 'splash': A.play('wade', { gain: 0.34 }); break; case 'surface': A.play('splash', { ...at, gain: 1.2, rate: 0.7, pri: 6, range: 60 }); A.play('tideRoar', { ...at, pri: 8, range: 70 }); break;
      case 'stomp': { const boss = e.s !== 'shepherd'; A.play('shepStep', { ...at, gain: boss ? 0.8 : 1, rate: boss ? 1.15 : 1, pri: 5, range: 55 }); if (!boss && d > 12) this.caption('cap.shepherd', e.x, e.z); break; }
      case 'crash': A.play('crash', { ...at, gain: 1.1, pri: 7, range: 60 }); break;
      case 'phase': A.play(CALL[e.s] ?? 'songbreak', { ...at, gain: 1.15, pri: 9, range: 90 }); break;
      case 'scrape': A.play('stiller', { ...at, gain: 0.35 + e.a * 0.9, pri: 5, range: 32 }); this.caption('cap.stiller', e.x, e.z); break;
      case 'skitter': A.play(e.s === 'index' ? 'skitter' : 'lurker', { ...at, gain: 0.4 + e.a * 0.8, pri: 5, range: 38 }); this.caption(e.s === 'index' ? 'cap.index' : 'cap.lurker', e.x, e.z); break;
      case 'landfoe': A.play('land', { ...at, gain: 0.8 }); break; case 'shieldstep': A.play('shieldstep', { ...at, gain: 0.8, pri: 3 }); break; case 'buff': A.play('chime', { ...at, gain: 0.2, rate: 0.5 }); break;
      case 'stolen': A.play('thief', { ...at, gain: 1.1, pri: 6 }); this.caption('cap.thief', e.x, e.z); break; case 'stumble': A.play('thiefTired', { ...at, gain: 0.9, pri: 3 }); break; case 'vanish': case 'blink': A.play('ignite', { ...at, gain: 0.7, rate: 0.7 }); break;
      case 'unmask': A.play('songbreak', { ...at, gain: 0.6, rate: 1.25, pri: 7 }); break; case 'songbreak': A.play('songbreak', { gain: 0.9, pri: 9 }); break; case 'shieldup': A.play('chime', { ...at, rate: 0.7, pri: 4 }); break;
      case 'beaconlit': A.play('beacon', { ...at, gain: 1.25, pri: 9, range: 90 }); A.dip(0.6, 1.4); break; case 'feed': case 'catch': A.note('feed', Math.floor(sat(e.a) * 2.99), { gain: 0.4 }); break;
      case 'bell': A.play('bell', { ...at, gain: e.a, pri: 7, range: 90 }); break; case 'chime': A.play('bell', { ...at, gain: 0.35 + e.a * 0.8, rate: 1.5, pri: 7, range: 90 }); this.caption('cap.bell', e.x, e.z); break;
      case 'reveal': A.play('quenchCall', { gain: 1, pri: 10, delay: 0.35 }); A.dip(0.75, 3); break;
      case 'crack': A.play('crack', { ...at, gain: 1, pri: 5 }); break; case 'collapse': A.play('collapse', { ...at, gain: 1, pri: 5, range: 50 }); break; case 'bridge': A.play('paper', { ...at, gain: 0.9, pri: 3 }); A.play('shieldstep', { ...at, gain: 0.5 }); break; case 'shuffle': A.play('shuffle', { gain: 0.75, pri: 6 }); break; case 'crate': A.play('crack', { ...at, gain: 0.8 }); break;
      case 'marked': A.play('notice', { ...at, gain: 0.5, rate: 0.7, pri: 4 }); break; case 'oil': A.play('oil', { gain: 0.6 }); break; case 'swap': A.play('swap', { gain: 0.5 }); break; case 'deny': A.play('deny', { gain: 0.5 }); break; case 'charged': A.play('charged', { gain: 0.45 }); break; case 'sizzle': A.play('sizzle', { gain: 0.6 }); break; case 'wisphit': A.play('halo', { ...at, gain: 0.7, rate: 0.8, pri: 6 }); break; case 'fell': A.play('death', { gain: 0.5, rate: 1.4 }); break;
      case 'cleared': A.play('cleared', { gain: 0.8, pri: 9, delay: 0.25 }); break;
      case 'shotend': if (e.s === 'gob') A.play('gob', { ...at, gain: 0.7 }); else if (e.s === 'note') A.play('impact', { ...at, gain: 0.5, rate: 0.6 }); break;
      default: break;
    }
  }
  /** Continuous sounds. */
  frame(sim: Sim, dt: number): void {
    const A = this.a, p = sim.player; this.runT -= dt; A.loop('beam', 'beam', p.beamOn && !p.dead ? 0.5 : 0, 0.8 + p.heat * 0.45); A.loop('charge', 'charge', p.charging && !p.dead ? 0.5 : 0);
    let c = null, cd = 1e9, moth = null, md = 9, thief = null; for (const e of sim.foes) { if (!e.alive || e.st === St.Hidden) continue; const d = Math.hypot(e.x - p.p.x, e.z - p.p.z); if ((e.type === 'chorister' || (e.type === 'cantor' && e.st === St.Special)) && d < cd) { cd = d; c = e; } if (e.type === 'moth' && d < md) { md = d; moth = e; } if (e.type === 'thief' && d < 22) thief = e; }
    A.loop('song', 'song', c && !p.dead ? (c.type === 'cantor' ? 0.9 : 0.55) : 0, c?.type === 'cantor' ? 0.75 : 1, c?.x ?? 0, (c?.y ?? 0) + 2, c?.z ?? 0); this.mothT -= dt; if (moth && this.mothT <= 0) { this.mothT = 0.55 + Math.random() * 0.5; A.play('moth', { x: moth.x, y: moth.y, z: moth.z, gain: 0.45 }); } this.giggle -= dt; if (thief && this.giggle <= 0) { this.giggle = 2.6 + Math.random() * 2; A.play('thief', { x: thief.x, y: thief.y + 1, z: thief.z, gain: 0.7, pri: 3 }); }
    if (sim.chase.on && !p.dead) { const q = sim.chase, d = Math.hypot(q.x - p.p.x, q.z - p.p.z); this.chase -= dt; if (this.chase <= 0) { this.chase = clamp(d / 26, 0.42, 1.3); A.play('shepStep', { x: q.x, y: q.y, z: q.z, gain: 1.3, rate: 0.7, pri: 8, range: 70 }); if (Math.random() < 0.4) { A.play('quenchCall', { x: q.x, y: q.y + 3, z: q.z, gain: 0.8, rate: 1.5, pri: 6, range: 60 }); this.caption('cap.chase', q.x, q.z); } } }
    const low = !p.dead && p.hp < p.maxHp * 0.34; this.heart -= dt; if (low && this.heart <= 0) { this.heart = 0.75 + (p.hp / p.maxHp) * 0.9; A.play('heart', { gain: 0.6, pri: 6, wet: 0 }); } void this.bellT;
    const boss = sim.foes.some((e) => e.alive && BOSSES.includes(e.type as never)); A.mood(p.dead ? 0 : Math.max(sim.tension, sim.chase.on ? 0.75 : 0), boss, sim.encounter.done || p.dead, low);
  }
}
