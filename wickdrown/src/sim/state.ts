import { Vector3 } from 'three';
import type { EnemyDef, EnemyType, Part, WeaponId } from './data.ts';
import { ENEMIES, PLAYER } from './data.ts';

export interface InputFrame { mx: number; mz: number; yaw: number; pitch: number; fire: boolean; dash: boolean; jump: boolean; jumpHeld: boolean; swap: boolean; flare: boolean }
export const emptyInput = (): InputFrame => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, fire: false, dash: false, jump: false, jumpHeld: false, swap: false, flare: false });

/** What the view and the sound react to. a and b carry amounts, s a type name. */
export interface SimEvent { k: string; x: number; y: number; z: number; a: number; b: number; s: string; x2: number; y2: number; z2: number }

export const enum St { Rise, Move, Windup, Strike, Recover, Stun, Special, Hidden }

export class Enemy {
  id = 0; type: EnemyType = 'husk'; def: EnemyDef = ENEMIES.husk; alive = false;
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0; vx = 0; vy = 0; vz = 0; yaw = 0; pyaw = 0;
  hp = 1; maxHp = 1; st: St = St.Rise; t = 0; dur = 0; seen = false; token = false; offNote = 0;
  stun = 0; slow = 0; burn = 0; burnT = 0; buff = 0; kx = 0; kz = 0; flash = 0; age = 0; lastHit = 0;
  /** Where it last made way and how long ago, to notice one that is caught somewhere. */
  wx = 0; wz = 0; wt = 0;
  /** Free fields for the behaviours. */
  a = 0; b = 0; c = 0; tx = 0; ty = 0; tz = 0; mode = 0; phase = 0; mark = 0; loot = 0;
  /** Surface normal for crawlers. */
  nx = 0; ny = 1; nz = 0; hop = 0; gait = 0; aim = 0; shield = 1; vis = 1; parts: Part[] = [];
  /** Aimed at something other than the player (escort light, decoy). */
  prey = 0;
}
export interface Ember { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; t: number; value: number; pull: boolean }
export interface Shot { on: boolean; kind: 'gob' | 'pot' | 'note' | 'page' | 'moth' | 'husk'; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; g: number; r: number; t: number; dmg: number; mine: boolean; home: number; hp: number }
export interface Zone { on: boolean; kind: 'pool' | 'fire' | 'glow' | 'decoy' | 'mark' | 'ring'; x: number; y: number; z: number; r: number; t: number; dur: number; a: number; hit: boolean }
export interface Beacon { x: number; y: number; z: number; fuel: number; need: number; lit: boolean; hold: number; active: boolean; catching: number }
export interface Bell { x: number; y: number; z: number; cool: number; swing: number }
export interface Oil { x: number; y: number; z: number; cool: number }

/** Counters that the achievements and the results screen read. */
export interface Tally { kills: number; dark: number; dashes: number; shots: number; hits: number; weak: number; damage: number; deaths: number; thieves: number; bells: number; time: number; flares: number; baited: number; lightSum: number; ticks: number; burned: number; perfect: number; pickups: number }
export const newTally = (): Tally => ({ kills: 0, dark: 0, dashes: 0, shots: 0, hits: 0, weak: 0, damage: 0, deaths: 0, thieves: 0, bells: 0, time: 0, flares: 0, baited: 0, lightSum: 0, ticks: 0, burned: 0, perfect: 0, pickups: 0 });

export class Player {
  readonly p = new Vector3(); readonly prev = new Vector3(); readonly v = new Vector3(); yaw = 0; pitch = 0;
  hp = PLAYER.hp; maxHp = PLAYER.hp; light = 60; maxLight = 100; dead = false;
  ground = 0; jumpBuf = 0; airborne = false; fallV = 0; dashT = 0; dashCool = 0; dashes = 1; dashX = 0; dashZ = 0; inv = 0; slam = false; stride = 0; inWater = 0; gliding = false;
  slots: [WeaponId, WeaponId | null] = ['snapwick', null]; cur: 0 | 1 = 0; cool = 0; charge = 0; charging = false; swapT = 0; heat = 0; beamOn = false; beamFoe = 0; firedDown = false; weakShot = false;
  halo = 0; echo = false; shotCount = 0; hurtT = 99; lastEmber = true; flareCool = 0; grace = 0; safeX = 0; safeY = 0; safeZ = 0; killT = 99;
}
