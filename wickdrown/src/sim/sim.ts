import { Vector3 } from 'three';
import { Rng } from '../core/rng.ts';
import { approach, clamp, damp, sat } from '../core/math.ts';
import { CollisionWorld } from '../world/collision.ts';
import { Nav } from '../world/nav.ts';
import type { LevelData } from '../world/builder.ts';
import { BRIGHT, DARK, DIFFICULTY, ENEMIES, PLAYER, UPGRADES, WEAPONS } from './data.ts';
import type { Difficulty, EncounterDef, EnemyType, WeaponId } from './data.ts';
import { Enemy, Player, St, newTally } from './state.ts';
import type { Beacon, Bell, Ember, InputFrame, Oil, Shot, SimEvent, Tally, Zone } from './state.ts';
import { tickEnemy, onEnemyHit } from './enemies.ts';
import { Encounter } from './encounters.ts';

export const DT = 1 / 60;
const MAX_FOES = 40;
const d = new Vector3();

export interface SimOptions { level: LevelData; def: EncounterDef; seed: number; difficulty: Difficulty; upgrades: Record<string, number>; slots: [WeaponId, WeaponId | null]; threat?: number; endless?: number }

export class Sim {
  readonly level: LevelData; readonly def: EncounterDef; readonly world: CollisionWorld; readonly nav: Nav; readonly rng: Rng; readonly opts: SimOptions;
  difficulty: Difficulty; time = 0; tick = 0; gravity = 1; water = -99;
  readonly player = new Player();
  readonly foes: Enemy[] = []; readonly embers: Ember[] = []; readonly shots: Shot[] = []; readonly zones: Zone[] = [];
  readonly beacons: Beacon[]; readonly bells: Bell[]; readonly oils: Oil[];
  readonly events: SimEvent[] = []; eventCount = 0;
  readonly flowP: Uint16Array; readonly flowG: Uint16Array; private flowT = 0; navDirty = false;
  up: Record<string, number>; tally: Tally = newTally(); encounter: Encounter; tokens = 0; private nextId = 1;
  /** Share of recent danger, 0 calm to 1 overwhelmed; drives pacing, ember drops and the music. */
  tension = 0; emberMul = 1; lightCap = 999; beamAngle = 0; beamOn = 0; beamHit = 0; private burnTick = 0; private moteKills = 0; score = 0; combo = 0; comboT = 0; threat: number;
  /** The light that must be escorted. */
  wisp = { on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, glow: 100, s: 0 };
  /** The thing that cannot be killed, as a distance along the path. */
  chase = { on: false, s: 0, x: 0, y: 0, z: 0, dx: 0, dz: 1 };

  constructor(o: SimOptions) {
    this.opts = o; this.level = o.level; this.def = o.def; this.difficulty = o.difficulty; this.up = o.upgrades; this.rng = new Rng(o.seed); this.threat = o.threat ?? 1;
    this.world = new CollisionWorld(o.level.collPos, o.level.collIdx, o.level.dyns);
    this.nav = new Nav(this.world, o.level.min, o.level.max, o.level.navTop, o.level.killY);
    this.flowP = this.nav.field(); this.flowG = this.nav.field();
    for (let i = 0; i < MAX_FOES; i++) this.foes.push(new Enemy());
    for (let i = 0; i < 140; i++) this.embers.push({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, t: 0, value: 0, pull: false });
    for (let i = 0; i < 48; i++) this.shots.push({ on: false, kind: 'gob', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, g: 0, r: 0, t: 0, dmg: 0, mine: false, home: 0, hp: 0 });
    for (let i = 0; i < 40; i++) this.zones.push({ on: false, kind: 'pool', x: 0, y: 0, z: 0, r: 0, t: 0, dur: 0, a: 0, hit: false });
    for (let i = 0; i < 256; i++) this.events.push({ k: '', x: 0, y: 0, z: 0, a: 0, b: 0, s: '', x2: 0, y2: 0, z2: 0 });
    this.beacons = o.level.beacons.map((b) => ({ x: b.x, y: b.y, z: b.z, fuel: 0, need: 26, lit: false, hold: 0, active: true, catching: 0 }));
    this.bells = o.level.bells.map((b) => ({ x: b.x, y: b.y, z: b.z, cool: 0, swing: 0 }));
    this.oils = o.level.oils.map((b) => ({ x: b.x, y: b.y, z: b.z, cool: 0 }));
    const s = o.level.start, p = this.player; p.p.set(s.x, s.y + 0.02, s.z); p.prev.copy(p.p); p.yaw = s.yaw; p.slots = [o.slots[0], o.slots[1]];
    p.maxHp = PLAYER.hp + 20 * this.lv('thickglass'); p.hp = p.maxHp; p.maxLight = 100 + 25 * this.lv('reservoir'); p.light = 60; p.safeX = s.x; p.safeY = s.y; p.safeZ = s.z;
    if (o.level.water) this.water = o.level.water.low;
    if (o.def.lowGravity) this.gravity = 0.42;
    this.nav.flow(this.flowP, s.x, s.z);
    this.encounter = new Encounter(this);
  }
  lv(id: string): number { return this.up[id] ?? 0; }
  get dark(): boolean { return this.player.light < DARK; }
  get bright(): boolean { return this.player.light >= BRIGHT; }
  get diff(): (typeof DIFFICULTY)[Difficulty] { return DIFFICULTY[this.difficulty]; }

  emit(k: string, x: number, y: number, z: number, a = 0, b = 0, s = '', x2 = 0, y2 = 0, z2 = 0): void {
    if (this.eventCount >= this.events.length) return;
    const e = this.events[this.eventCount++] as SimEvent; e.k = k; e.x = x; e.y = y; e.z = z; e.a = a; e.b = b; e.s = s; e.x2 = x2; e.y2 = y2; e.z2 = z2;
  }

  // ---------------------------------------------------------------- step
  step(i: InputFrame): void {
    this.time += DT; this.tick++; this.tally.time += DT; this.tally.ticks++; this.tally.lightSum += this.player.light;
    this.moveBoxes(); this.tideStep();
    this.playerStep(i); this.weaponStep(i);
    this.flowT -= DT;
    if (this.flowT <= 0) { this.flowT = 0.22; if (this.navDirty) { this.nav.refresh(); this.navDirty = false; } this.nav.flow(this.flowP, this.player.p.x, this.player.p.z, this.player.p.y); }
    for (const e of this.foes) if (e.alive) { e.px = e.x; e.py = e.y; e.pz = e.z; e.pyaw = e.yaw; e.age += DT; e.flash = Math.max(0, e.flash - DT * 6); e.lastHit += DT; this.status(e); if (e.alive) tickEnemy(this, e, DT); }
    this.separate(); this.shotStep(); this.emberStep(); this.zoneStep(); this.beamStep(); this.encounter.tick(DT);
    this.comboT -= DT; if (this.comboT <= 0) this.combo = 0;
    let near = 0; for (const e of this.foes) if (e.alive && e.st !== St.Hidden) near += e.def.threat * (Math.hypot(e.x - this.player.p.x, e.z - this.player.p.z) < 14 ? 1 : 0.35);
    const want = sat(near / 11 + (1 - this.player.hp / this.player.maxHp) * 0.45 + (this.chase.on ? 0.6 : 0)); this.tension += (want - this.tension) * DT * (want > this.tension ? 0.8 : 0.25);
    const p = this.player; this.emberMul = this.diff.ember * (p.hp < p.maxHp * 0.35 ? 1.45 : p.light < 15 ? 1.25 : p.light > 72 ? 0.5 : 1) * (1 + 0.2 * this.lv('richash'));
  }

  // ---------------------------------------------------------------- world
  private moveBoxes(): void {
    for (const b of this.world.boxes) {
      b.px = b.x; b.py = b.y; b.pz = b.z;
      if (b.x !== b.tx || b.y !== b.ty || b.z !== b.tz) {
        const s = b.speed * DT; b.x = approach(b.x, b.tx, s); b.y = approach(b.y, b.ty, s); b.z = approach(b.z, b.tz, s);
      }
    }
  }
  setBox(i: number, x: number, y: number, z: number, speed: number): void { const b = this.world.boxes[i]; if (!b) return; b.tx = x; b.ty = y; b.tz = z; b.speed = speed; this.navDirty = true; }
  tide = 0; tideHold = -1;
  private tideStep(): void {
    const w = this.level.water; if (!w) return;
    const want = this.tideHold >= 0 ? this.tideHold : w.period > 0 ? sat(0.5 - 0.75 * Math.cos((this.time / w.period) * Math.PI * 2)) : 0;
    this.tide += clamp(want - this.tide, -DT * 0.22, DT * 0.22); this.water = w.low + (w.high - w.low) * this.tide;
  }

  // ---------------------------------------------------------------- player
  private playerStep(i: InputFrame): void {
    const p = this.player, up = this.lv.bind(this); p.prev.copy(p.p); p.yaw = i.yaw; p.pitch = clamp(i.pitch, -1.5, 1.5);
    p.hurtT += DT; p.killT += DT; p.inv = Math.max(0, p.inv - DT); p.jumpBuf = i.jump ? PLAYER.buffer : p.jumpBuf - DT; p.flareCool -= DT; p.grace -= DT;
    if (p.dead) { p.v.set(0, 0, 0); return; }
    const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), ml = Math.hypot(i.mx, i.mz), k = ml > 1 ? 1 / ml : 1, wx = (i.mx * cs - i.mz * sn) * k, wz = (-i.mx * sn - i.mz * cs) * k;
    // Dash
    const maxD = 1 + up('twinstep'), cool = PLAYER.dashCool * (1 - 0.2 * up('quickstep'));
    if (p.dashes < maxD) { p.dashCool -= DT; if (p.dashCool <= 0) { p.dashes++; p.dashCool = cool; this.emit('dashready', p.p.x, p.p.y, p.p.z); } }
    if (i.dash && p.dashes > 0 && p.dashT <= 0) {
      if (p.dashes === maxD) p.dashCool = cool;
      p.dashes--; p.dashT = PLAYER.dashTime; p.inv = Math.max(p.inv, PLAYER.iframes); p.echo = up('echo') > 0; this.tally.dashes++; p.slam = false;
      const l = Math.hypot(wx, wz); if (l > 0.1) { p.dashX = wx / l; p.dashZ = wz / l; } else { p.dashX = -sn; p.dashZ = -cs; }
      this.emit('dash', p.p.x, p.p.y, p.p.z, p.dashX, p.dashZ);
      if (up('afterglow')) this.zone('decoy', p.p.x, p.p.y, p.p.z, 1, 2.6, 0);
    }
    const speed = PLAYER.speed * (1 + 0.08 * up('fleet')) * (1 - 0.38 * sat(p.inWater / 0.9)) * (p.charging ? 0.8 : 1);
    if (p.dashT > 0) {
      p.dashT -= DT; p.v.x = p.dashX * PLAYER.dashSpeed; p.v.z = p.dashZ * PLAYER.dashSpeed; p.v.y = Math.max(0, p.v.y * 0.6);
      if (up('ashstep')) for (const e of this.foes) if (e.alive && e.lastHit > 0.1 && Math.hypot(e.x - p.p.x, e.z - p.p.z) < 1.9 + e.def.radius && Math.abs(e.y - p.p.y) < 2.6) { this.ignite(e, 3.2); this.hurtFoe(e, 10, 1, p.dashX, p.dashZ, 'fire'); }
      if (p.dashT <= 0) { p.v.x = p.dashX * 9; p.v.z = p.dashZ * 9; }
    } else {
      const a = (p.airborne ? PLAYER.air : PLAYER.accel) * DT, tx = wx * speed, tz = wz * speed; let dx = tx - p.v.x, dz = tz - p.v.z; const l = Math.hypot(dx, dz); if (l > a) { dx *= a / l; dz *= a / l; } p.v.x += dx; p.v.z += dz;
      let g = PLAYER.gravity * this.gravity; p.gliding = false;
      if (up('glide') && i.jumpHeld && p.v.y < 0 && p.airborne) { p.gliding = true; g *= 0.18; if (p.v.y < -2) p.v.y = -2; }
      if (!i.jumpHeld && p.v.y > 2.5) g *= 1.7;
      if (p.slam) g = 90; p.v.y -= g * DT; if (p.v.y < -34) p.v.y = -34;
    }
    p.ground = p.airborne ? p.ground - DT : PLAYER.coyote;
    if (p.jumpBuf > 0 && p.ground > 0) { p.v.y = PLAYER.jump * (this.gravity < 1 ? 0.86 : 1); p.jumpBuf = 0; p.ground = 0; p.airborne = true; this.emit('jump', p.p.x, p.p.y, p.p.z); }
    else if (i.jump && up('fallingstar') && p.airborne && p.ground < -0.12 && !p.slam) { p.slam = true; p.v.y = -8; this.emit('slamstart', p.p.x, p.p.y, p.p.z); }
    const ride = this.world.groundBox; if (ride && !p.airborne) { p.p.x += ride.x - ride.px; p.p.y += ride.y - ride.py; p.p.z += ride.z - ride.pz; }
    const fall = p.v.y, ox = p.p.x, oy = p.p.y, oz = p.p.z; p.p.addScaledVector(p.v, DT);
    this.world.resolve(p.p, p.v, PLAYER.radius, PLAYER.height); this.world.keepOut(ox, oy, oz, p.p, p.v);
    const was = p.airborne; p.airborne = !this.world.grounded;
    // Stay glued to slopes and small steps on the way down.
    if (p.airborne && !was && p.v.y <= 0 && p.dashT <= 0) { const f = this.world.floor(p.p.x, p.p.y + 0.3, p.p.z, 0.72); if (f !== null) { p.p.y = f; p.v.y = 0; p.airborne = false; } }
    if (was && !p.airborne) {
      this.emit('land', p.p.x, p.p.y, p.p.z, -fall);
      if (p.slam) { p.slam = false; this.burst(p.p.x, p.p.y, p.p.z, 5, 34, 0.7, 'slam'); }
    }
    if (!p.airborne && p.dashT <= 0) { const v = Math.hypot(p.v.x, p.v.z); p.stride += v * DT; if (p.stride > 2.5) { p.stride = 0; this.emit(p.inWater > 0.1 ? 'splash' : 'step', p.p.x, p.p.y, p.p.z, v); } }
    p.inWater = this.water - p.p.y; if (p.inWater > 1.25) this.drain(7 * DT);
    if (!p.airborne && this.world.groundBox === null && this.nav.ok(p.p.x, p.p.z) && Math.abs(this.nav.height(p.p.x, p.p.z) - p.p.y) < 0.5 && p.inWater < 0.6) { p.safeX = p.p.x; p.safeY = p.p.y; p.safeZ = p.p.z; }
    // Nobody stays locked in: standing for two seconds where no way leads on counts as a fall, without the harm.
    if (this.tick % 30 === 0) { if (this.world.groundBox !== null || this.nav.ok(p.p.x, p.p.z) || this.wayOut(p.p.x, p.p.y, p.p.z)) this.locked = 0; else if (!p.airborne || this.locked > 0) this.locked++; if (this.locked >= 4 && p.p.y > this.level.killY) { this.locked = 0; p.p.set(p.safeX, p.safeY + 0.1, p.safeZ); p.prev.copy(p.p); p.v.set(0, 0, 0); p.inv = 1.2; this.emit('fell', p.p.x, p.p.y, p.p.z); } }
    if (p.p.y < this.level.killY) { const a = this.def.type === 'cross' && this.time - this.fellAt < 6 ? this.level.spawns.find((q) => q.tag === `i${this.encounter.step}`) : undefined; if (a) { p.safeX = a.x; p.safeY = a.y; p.safeZ = a.z; } this.fellAt = this.time; p.p.set(p.safeX, p.safeY + 0.1, p.safeZ); p.prev.copy(p.p); p.v.set(0, 0, 0); p.slam = false; this.damagePlayer(16, p.p.x, p.p.z, 'fall', true); p.inv = 1.2; this.emit('fell', p.p.x, p.p.y, p.p.z); }
    const l = this.level; p.p.x = clamp(p.p.x, l.min[0], l.max[0]); p.p.z = clamp(p.p.z, l.min[1], l.max[1]);
    // Light recovers to a small minimum on its own.
    const floor = Math.min(this.lightCap, 20 + 8 * up('stubborn')); if (p.light < floor) p.light = Math.min(floor, p.light + 5 * DT);
    if (p.light > this.lightCap) p.light = Math.max(this.lightCap, p.light - 30 * DT);
    if (up('cindertrail') && this.bright && !p.airborne && this.tick % 12 === 0 && Math.hypot(p.v.x, p.v.z) > 3) this.zone('fire', p.p.x, p.p.y, p.p.z, 1.1, 2.4, 0);
    for (const o of this.oils) { o.cool -= DT; if (o.cool <= 0 && Math.hypot(o.x - p.p.x, o.z - p.p.z) < 1.5 && Math.abs(o.y - p.p.y) < 2.4 && (p.light < p.maxLight - 4 || p.hp < p.maxHp)) { o.cool = 26; this.gain(42); this.heal(14); this.tally.pickups++; this.emit('oil', o.x, o.y, o.z); } }
    if (i.flare) this.flare();
  }
  gain(v: number): void { const p = this.player, cap = Math.min(p.maxLight, this.lightCap); p.light = Math.min(Math.max(cap, p.light), p.light + v); }
  drain(v: number): void { const p = this.player; p.light = Math.max(0, p.light - v); }
  heal(v: number): void { const p = this.player; if (!p.dead) p.hp = Math.min(p.maxHp, p.hp + v); }
  get flareCost(): number { return Math.max(8, 30 - 9 * this.lv('thinflare')); }
  flare(free = false): void {
    const p = this.player, cost = this.flareCost; if (!free && (p.flareCool > 0 || p.dead)) return;
    if (!free && p.light < cost) { this.emit('deny', p.p.x, p.p.y, p.p.z); p.flareCool = 0.3; return; }
    if (!free) { p.light -= cost; p.flareCool = 0.8; this.tally.flares++; }
    const r = 7.5 * (1 + 0.35 * this.lv('wideflare')); this.emit('flare', p.p.x, p.p.y + 1.2, p.p.z, r);
    for (const e of this.foes) {
      if (!e.alive || e.st === St.Hidden) continue; const dx = e.x - p.p.x, dz = e.z - p.p.z, l = Math.hypot(dx, dz); if (l > r + e.def.radius || Math.abs(e.y - p.p.y) > 7) continue;
      this.stunFoe(e, 1.7); const k = 9 / e.def.heavy; e.kx += (dx / (l || 1)) * k; e.kz += (dz / (l || 1)) * k; this.hurtFoe(e, 12, 1, dx / (l || 1), dz / (l || 1), 'flare');
    }
    for (const z of this.zones) if (z.on && z.kind === 'pool' && Math.hypot(z.x - p.p.x, z.z - p.p.z) < r) z.t = Math.min(z.t, 0.3);
    for (const s of this.shots) if (s.on && !s.mine && Math.hypot(s.x - p.p.x, s.z - p.p.z) < r) { s.on = false; this.emit('shotend', s.x, s.y, s.z, 0, 0, s.kind); }
    if (this.lv('undertow')) for (const m of this.embers) if (m.on) m.pull = true;
    this.encounter.onFlare(r);
  }
  /** Returns true when the blow landed. */
  damagePlayer(dmg: number, sx: number, sz: number, cause: string, raw = false): boolean {
    const p = this.player; if (p.dead || this.encounter.done) return false;
    if (!raw && p.inv > 0) { if (p.dashT > -0.12 && p.dashT > 0) { this.tally.perfect++; if (this.lv('mirrorstep') && p.flareCool <= 0) { p.flareCool = 1.2; this.flare(true); } } return false; }
    if (p.halo > 0 && !raw) { p.halo--; p.inv = 0.5; this.emit('halo', p.p.x, p.p.y + 1, p.p.z, p.halo); return false; }
    const v = Math.round(dmg * this.diff.dmg * (raw ? 1 : 1 + 0.1 * this.def.region)); p.hp -= v; p.hurtT = 0; p.inv = raw ? p.inv : 0.45; this.tally.damage += v; this.tension = Math.min(1, this.tension + v / 160);
    this.emit('hurt', p.p.x, p.p.y, p.p.z, v, Math.atan2(sx - p.p.x, sz - p.p.z), cause);
    if (p.hp <= 0) {
      if (this.lv('lastember') && p.lastEmber) { p.lastEmber = false; p.hp = 30; p.light = p.maxLight; p.inv = 2; this.flare(true); this.emit('lastember', p.p.x, p.p.y, p.p.z); }
      else if (this.def.opening && this.encounter.mercy > 0) { this.encounter.mercy--; p.hp = 45; p.inv = 1.5; this.flare(true); }
      else { p.hp = 0; p.dead = true; p.beamOn = false; this.tally.deaths++; this.emit('death', p.p.x, p.p.y, p.p.z, 0, 0, cause); }
    }
    return true;
  }

  // ---------------------------------------------------------------- weapons
  private weaponStep(i: InputFrame): void {
    const p = this.player; p.cool -= DT; p.swapT = Math.max(0, p.swapT - DT); if (p.dead) return;
    if (i.swap && p.slots[1] && p.swapT <= 0) { p.cur = p.cur ? 0 : 1; p.swapT = 0.28; p.cool = Math.max(p.cool, 0.24); p.charge = 0; p.charging = false; this.emit('swap', p.p.x, p.p.y, p.p.z, 0, 0, p.slots[p.cur] ?? ''); }
    const id = p.slots[p.cur] ?? 'snapwick', w = WEAPONS[id], rate = w.rate * (1 + 0.15 * this.lv('swiftwick')), cost = this.cost(id);
    const beamWas = p.beamOn; p.beamOn = false;
    if (w.mode === 'charge') {
      if (i.fire && p.cool <= 0) { if (!p.charging) { p.charging = true; p.charge = 0; this.emit('charge', p.p.x, p.p.y, p.p.z); } const was = p.charge; p.charge = Math.min(1, p.charge + DT * rate * 0.85); if (was < 1 && p.charge >= 1) this.emit('charged', p.p.x, p.p.y, p.p.z); }
      else if (p.charging) {
        p.charging = false; const c = p.charge; p.charge = 0; p.cool = 0.4; p.weakShot = p.light < cost * 0.5;
        if (p.weakShot) this.sparkShot(); else { this.pay(cost * (0.35 + 0.65 * c)); this.fired(id, c); this.pierce(w.dmg * (0.18 + 0.82 * c * c), w.range, w.knock * c); }
      }
    } else if (i.fire && p.cool <= 0 && p.swapT <= 0) {
      p.cool += 1 / rate; if (p.cool < 0) p.cool = 1 / rate;
      if (p.light < cost * (w.mode === 'beam' ? 0.1 : 1)) { if (w.mode === 'beam') p.cool = 0.3; this.sparkShot(); }
      else {
        p.weakShot = false; const twice = p.echo && w.mode !== 'beam' ? 2 : 1; p.echo = w.mode === 'beam' ? p.echo : false;
        this.pay(w.mode === 'beam' ? cost / rate : cost);
        if (w.mode !== 'beam') this.fired(id, 1); else { p.beamOn = true; if (!beamWas) this.emit('beamstart', p.p.x, p.p.y, p.p.z); }
        for (let n = 0; n < twice; n++) {
          if (w.mode === 'hit') this.hitscan(w.dmg, w.pellets, w.spread + n * 0.02, w.range, w.knock);
          else if (w.mode === 'beam') this.beam(w.dmg, w.range);
          else if (w.mode === 'arc') this.arc(w.dmg, w.range, 5);
          else this.lob(n);
        }
      }
    } else if (w.mode === 'beam' && i.fire && beamWas && p.light > 1) p.beamOn = true;
    if (!p.beamOn) p.heat = Math.max(0, p.heat - DT * 2);
    if (p.cool < -0.01 && !i.fire) p.cool = 0;
  }
  cost(id: WeaponId): number { return WEAPONS[id].cost * (1 - 0.15 * this.lv('thrift')) * (this.dark && this.lv('nightwell') ? 0.45 : 1); }
  private pay(v: number): void { this.drain(v); }
  private fired(id: WeaponId, c: number): void { const p = this.player; this.tally.shots++; this.emit('fire', p.p.x, p.p.y + PLAYER.eye, p.p.z, c, this.dark ? 1 : 0, id); }
  private sparkShot(): void { const p = this.player; p.cool = 0.36; p.weakShot = true; this.emit('fire', p.p.x, p.p.y + PLAYER.eye, p.p.z, 0.4, 0, 'spark'); this.hitscan(7, 1, 0.004, 40, 0.5); }
  dirFrom(yaw: number, pitch: number, out: Vector3): Vector3 { const c = Math.cos(pitch); return out.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c); }
  /** Nearest enemy part along a ray. */
  foeHit = { e: null as Enemy | null, t: 0, weak: 1 };
  rayFoe(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, fat = 0.07, skip: Enemy | null = null): boolean {
    const h = this.foeHit; h.e = null; h.t = max; h.weak = 1;
    for (const e of this.foes) {
      if (!e.alive || e === skip || e.st === St.Hidden) continue;
      const cx = e.x - ox, cy = e.y + e.def.height * 0.5 - oy, cz = e.z - oz, R = e.def.height * 0.6 + e.def.radius + 1.6, al = cx * dx + cy * dy + cz * dz; if (al < -R || al > h.t + R || cx * cx + cy * cy + cz * cz - al * al > R * R * 1.5) continue;
      const s = Math.sin(e.yaw), c = Math.cos(e.yaw);
      for (const q of e.parts) {
        const px = e.x + q.x * c + q.z * s - ox, py = e.y + q.y - oy, pz = e.z - q.x * s + q.z * c - oz, b = px * dx + py * dy + pz * dz, r = q.r + fat, m = px * px + py * py + pz * pz - b * b; if (m > r * r) continue;
        const t = Math.max(0, b - Math.sqrt(r * r - m)) - (q.weak ? 0.25 : 0); if (t < h.t && b > -r) { h.t = Math.max(0, t); h.e = e; h.weak = q.weak ?? 1; }
      }
    }
    return h.e !== null;
  }
  private hitscan(dmg: number, pellets: number, spread: number, range: number, knock: number): void {
    const p = this.player, ox = p.p.x, oy = p.p.y + PLAYER.eye, oz = p.p.z; let any = false;
    for (let n = 0; n < pellets; n++) {
      const a = this.rng.next() * 6.283, r = spread * Math.sqrt(this.rng.next()); this.dirFrom(p.yaw + Math.cos(a) * r, p.pitch + Math.sin(a) * r, d);
      const dx = d.x, dy = d.y, dz = d.z, wall = this.world.ray(ox, oy, oz, dx, dy, dz, range), wt = wall ? this.world.hit.t : range, nx = this.world.hit.nx, ny = this.world.hit.ny, nz = this.world.hit.nz, box = this.world.hit.box;
      if (this.rayFoe(ox, oy, oz, dx, dy, dz, wt, pellets > 1 ? 0.12 : 0.07) && this.foeHit.e) {
        const e = this.foeHit.e, t = this.foeHit.t, fall = pellets > 1 ? 1 - 0.65 * sat((t - 7) / 13) : 1; any = true;
        this.emit('tracer', ox, oy, oz, 1, n, '', ox + dx * t, oy + dy * t, oz + dz * t); this.shotLands(e, dmg * fall, this.foeHit.weak, dx, dz, ox + dx * t, oy + dy * t, oz + dz * t, knock);
      } else {
        const x = ox + dx * wt, y = oy + dy * wt, z = oz + dz * wt; this.emit('tracer', ox, oy, oz, 0, n, '', x, y, z);
        if (!this.encounter.onShot(ox, oy, oz, dx, dy, dz, wt, dmg) && wall) {
          this.emit('impact', x, y, z, 0, 0, '', nx, ny, nz); if (box) this.encounter.onBoxShot(box);
          if (this.lv('ricochet')) { const e = this.nearestFoe(x, y, z, 13, null); if (e && this.world.clear(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1, e.x, e.y + e.def.height * 0.5, e.z)) { this.emit('tracer', x, y, z, 2, 0, '', e.x, e.y + e.def.height * 0.5, e.z); this.shotLands(e, dmg * 0.6, 1, dx, dz, e.x, e.y + e.def.height * 0.5, e.z, 0.3); any = true; } }
        }
      }
    }
    if (any) this.tally.hits++;
  }
  /** Every player hit goes through here, so that all on-hit upgrades work with all weapons. */
  private shotLands(e: Enemy, dmg: number, weak: number, dx: number, dz: number, x: number, y: number, z: number, knock: number): void {
    const p = this.player, kill = this.hurtFoe(e, dmg, weak, dx, dz, 'shot', x, y, z); e.kx += (dx * knock * 1.6) / e.def.heavy; e.kz += (dz * knock * 1.6) / e.def.heavy;
    if (this.dark && this.lv('coldburn')) e.slow = 2.2;
    if (weak > 1 && this.lv('wickthief') && dmg > 2) this.gain(Math.min(3, dmg * 0.25));
    const s = this.lv('stormwick'); if (s && dmg > 2) { p.shotCount++; if (p.shotCount % (s > 1 ? 4 : 6) === 0) this.chain(e, 14, 3, 7); }
    if (kill && this.lv('nightwell') && this.dark) this.gain(5);
  }
  private pierce(dmg: number, range: number, knock: number): void {
    const p = this.player, ox = p.p.x, oy = p.p.y + PLAYER.eye, oz = p.p.z; this.dirFrom(p.yaw, p.pitch, d); const dx = d.x, dy = d.y, dz = d.z, wall = this.world.ray(ox, oy, oz, dx, dy, dz, range), wt = wall ? this.world.hit.t : range, nx = this.world.hit.nx, ny = this.world.hit.ny, nz = this.world.hit.nz;
    this.emit('tracer', ox, oy, oz, 3, 0, '', ox + dx * wt, oy + dy * wt, oz + dz * wt); let any = false;
    const list = this.foes.filter((e) => e.alive);
    for (const e of list) { let hit = false; const st = e.parts; const s = Math.sin(e.yaw), c = Math.cos(e.yaw); let best = 1e9, wk = 1; for (const q of st) { const px = e.x + q.x * c + q.z * s - ox, py = e.y + q.y - oy, pz = e.z - q.x * s + q.z * c - oz, b = px * dx + py * dy + pz * dz, r = q.r + 0.14, m = px * px + py * py + pz * pz - b * b; if (m < r * r && b > 0 && b < wt + 0.4) { hit = true; const t = b - (q.weak ? 1 : 0); if (t < best) { best = t; wk = q.weak ?? 1; } } } if (hit && e.st !== St.Hidden) { any = true; this.shotLands(e, dmg, wk, dx, dz, ox + dx * best, oy + dy * best, oz + dz * best, knock); } }
    if (!this.encounter.onShot(ox, oy, oz, dx, dy, dz, wt, dmg * 0.4) && wall) this.emit('impact', ox + dx * wt, oy + dy * wt, oz + dz * wt, 1, 0, '', nx, ny, nz);
    if (any) this.tally.hits++;
  }
  beamEnd = new Vector3();
  private beam(dmg: number, range: number): void {
    const p = this.player, ox = p.p.x, oy = p.p.y + PLAYER.eye, oz = p.p.z; this.dirFrom(p.yaw, p.pitch, d); const dx = d.x, dy = d.y, dz = d.z, wt = this.world.ray(ox, oy, oz, dx, dy, dz, range) ? this.world.hit.t : range;
    if (this.rayFoe(ox, oy, oz, dx, dy, dz, wt, 0.16) && this.foeHit.e) {
      const e = this.foeHit.e, t = this.foeHit.t; p.heat = p.beamFoe === e.id ? Math.min(1, p.heat + 0.05 / 1.5) : p.heat * 0.4; p.beamFoe = e.id; this.beamEnd.set(ox + dx * t, oy + dy * t, oz + dz * t);
      this.shotLands(e, dmg * (0.75 + 1.5 * p.heat), this.foeHit.weak, dx, dz, this.beamEnd.x, this.beamEnd.y, this.beamEnd.z, 0.05); if (p.heat > 0.9) this.ignite(e, 1.5); this.tally.hits++;
    } else { this.beamEnd.set(ox + dx * wt, oy + dy * wt, oz + dz * wt); p.heat *= 0.96; this.encounter.onShot(ox, oy, oz, dx, dy, dz, wt, dmg); if (this.tick % 9 === 0) this.emit('impact', this.beamEnd.x, this.beamEnd.y, this.beamEnd.z, 2, 0, '', this.world.hit.nx, this.world.hit.ny, this.world.hit.nz); }
    this.tally.shots++;
  }
  nearestFoe(x: number, y: number, z: number, r: number, skip: readonly number[] | null): Enemy | null {
    let best: Enemy | null = null, bd = r; for (const e of this.foes) { if (!e.alive || e.st === St.Hidden || skip?.includes(e.id)) continue; const l = Math.hypot(e.x - x, e.y + e.def.height * 0.5 - y, e.z - z) - e.def.radius; if (l < bd) { bd = l; best = e; } } return best;
  }
  /** Lightning from one enemy to the next. */
  private chain(from: Enemy, dmg: number, jumps: number, r: number): void {
    const done = [from.id]; let x = from.x, y = from.y + from.def.height * 0.6, z = from.z;
    for (let n = 0; n < jumps; n++) { const e = this.nearestFoe(x, y, z, r, done); if (!e) break; done.push(e.id); const ey = e.y + e.def.height * 0.6; this.emit('arc', x, y, z, 1, 0, '', e.x, ey, e.z); this.hurtFoe(e, dmg * 0.85 ** n, 1, 0, 0, 'arc'); this.stunFoe(e, 0.25); x = e.x; y = ey; z = e.z; }
  }
  private arc(dmg: number, range: number, jumps: number): void {
    const p = this.player, ox = p.p.x, oy = p.p.y + PLAYER.eye, oz = p.p.z; this.dirFrom(p.yaw, p.pitch, d); const dx = d.x, dy = d.y, dz = d.z;
    // The fork finds its first target in a cone.
    let best: Enemy | null = null, bs = 0.955;
    for (const e of this.foes) { if (!e.alive || e.st === St.Hidden) continue; const ex = e.x - ox, ey = e.y + e.def.height * 0.6 - oy, ez = e.z - oz, l = Math.hypot(ex, ey, ez); if (l > range + e.def.radius) continue; const c = (ex * dx + ey * dy + ez * dz) / l + 0.04 * (1 - l / range) + (l < 3 ? 0.05 : 0); if (c > bs && this.world.clear(ox, oy, oz, e.x, e.y + e.def.height * 0.6, e.z)) { bs = c; best = e; } }
    if (best) { const e = best, y = e.y + e.def.height * 0.6; this.emit('arc', ox, oy, oz, 0, 0, '', e.x, y, e.z); this.rayFoe(ox, oy, oz, dx, dy, dz, range); const wk = this.foeHit.e === e ? this.foeHit.weak : 1; this.shotLands(e, dmg, wk, dx, dz, e.x, y, e.z, 0.6); this.stunFoe(e, 0.3); this.chain(e, dmg * 0.8, jumps - 1, 7.5); this.tally.hits++; }
    else { const wt = this.world.ray(ox, oy, oz, dx, dy, dz, range) ? this.world.hit.t : range; this.emit('arc', ox, oy, oz, 0, 0, '', ox + dx * wt, oy + dy * wt, oz + dz * wt); this.encounter.onShot(ox, oy, oz, dx, dy, dz, wt, dmg); }
  }
  private lob(n: number): void { const p = this.player; this.dirFrom(p.yaw + n * 0.09, p.pitch + 0.1, d); this.shoot('pot', p.p.x + d.x * 0.6, p.p.y + PLAYER.eye - 0.1, p.p.z + d.z * 0.6, d.x * 23, d.y * 23 + 1, d.z * 23, 15, 0.16, WEAPONS.flarepot.dmg, true, 3); }

  // ---------------------------------------------------------------- damage to enemies
  dmgMul(): number { const p = this.player; return p.light < DARK ? 1.6 + 0.25 * this.lv('darkhunter') : p.light >= BRIGHT ? 1 + 0.2 * this.lv('radiance') : 1; }
  /** Applies damage and returns true when it killed. */
  hurtFoe(e: Enemy, dmg: number, weak: number, dx: number, dz: number, src: string, x = e.x, y = e.y + e.def.height * 0.6, z = e.z): boolean {
    if (!e.alive) return false;
    const w = weak > 1 ? weak * (1 + 0.3 * this.lv('keeneye')) : 1; let v = dmg * w * this.dmgMul();
    v = onEnemyHit(this, e, v, weak, dx, dz, src);
    if (e.buff > 0 && e.type !== 'chorister') v *= 0.6;
    if (v <= 0) { this.emit('block', x, y, z, 0, 0, e.type); return false; }
    e.hp -= v; e.lastHit = 0; if (src !== 'burn') e.flash = 1; e.seen = true; if (weak > 1) this.tally.weak++;
    this.emit('hit', x, y, z, v, weak > 1 ? 1 : 0, src);
    if (e.hp > 0) return false;
    this.kill(e, src, dx, dz); return true;
  }
  kill(e: Enemy, src: string, dx = 0, dz = 0): void {
    e.alive = false; this.releaseToken(e); this.tally.kills++; if (this.dark) this.tally.dark++; if (e.burn > 0) this.tally.burned++; this.player.killT = 0;
    this.comboT = 4; this.combo++; this.score += Math.round(e.def.score * (1 + Math.min(20, this.combo) * 0.05) * (this.dark ? 1.5 : 1));
    this.emit('kill', e.x, e.y, e.z, e.yaw, e.def.height, e.type, dx, e.id, dz);
    const n = Math.max(1, Math.round(e.def.embers * this.emberMul)); for (let i = 0; i < n; i++) this.ember(e.x, e.y + e.def.height * 0.5, e.z, 5);
    if (e.loot > 0) { for (let i = 0; i < Math.ceil(e.loot / 6); i++) this.ember(e.x, e.y + 0.6, e.z, 6); }
    if (e.burn > 0 && this.lv('pyre')) this.burst(e.x, e.y + 0.6, e.z, 3.4, 26, 0.4, 'pyre');
    const t = this.lv('tamemoth'); if (t && src !== 'moth') { this.moteKills++; if (this.moteKills % (t > 1 ? 2 : 3) === 0) this.shoot('moth', e.x, e.y + 1.4, e.z, 0, 4, 0, 0, 0.2, 26, true, 9); }
    this.encounter.onKill(e);
  }
  stunFoe(e: Enemy, t: number): void { if (e.def.heavy >= 99 || e.st === St.Hidden || e.st === St.Rise) return; const k = e.type === 'shepherd' ? 0.25 : 1; if (e.stun < t * k) e.stun = t * k; if (e.st === St.Windup || e.st === St.Strike) { if (e.type !== 'shepherd') { e.st = St.Move; e.t = 0; this.releaseToken(e); } } }
  ignite(e: Enemy, t: number): void { if (e.burn <= 0) this.emit('ignite', e.x, e.y + 1, e.z); e.burn = Math.max(e.burn, t); }
  private status(e: Enemy): void {
    e.slow = Math.max(0, e.slow - DT); e.buff = Math.max(0, e.buff - DT); if (e.stun > 0) e.stun -= DT;
    if (e.burn > 0) { e.burn -= DT; e.burnT += DT; if (e.burnT > 0.25) { e.burnT = 0; this.hurtFoe(e, 3.2 * (1 + 0.6 * this.lv('slowburn')), 1, 0, 0, 'burn'); } }
  }
  /** Friendly explosion. */
  burst(x: number, y: number, z: number, r: number, dmg: number, stun: number, s: string): void {
    this.emit('burst', x, y, z, r, 0, s);
    for (const e of this.foes) { if (!e.alive || e.st === St.Hidden) continue; const dx = e.x - x, dy = e.y + e.def.height * 0.5 - y, dz = e.z - z, l = Math.max(0, Math.hypot(dx, dy * 0.6, dz) - e.def.radius); if (l > r) continue; const f = 1 - 0.55 * (l / r), h = Math.hypot(dx, dz) || 1; e.kx += (dx / h) * 7 * f / e.def.heavy; e.kz += (dz / h) * 7 * f / e.def.heavy; if (stun) this.stunFoe(e, stun); if (s === 'pyre' || s === 'pot') this.ignite(e, 2.5); this.hurtFoe(e, dmg * f, 1, dx / h, dz / h, s); }
    this.encounter.onBurst(x, y, z, r);
  }

  private fellAt = -99;
  // ---------------------------------------------------------------- spawning
  /** Later regions and later steps of a descent breed tougher bodies, as the player grows too. */
  private get tough(): number { return this.opts.endless === undefined ? 1 + 0.18 * this.def.region : 1 + 0.35 * Math.max(0, this.threat - 0.75); }
  spawn(type: EnemyType, x: number, y: number, z: number, yaw = 0): Enemy | null {
    const e = this.foes.find((f) => !f.alive); if (!e) return null; const q = ENEMIES[type];
    e.id = this.nextId++; e.type = type; e.def = q; e.alive = true; e.x = e.px = x; e.y = e.py = y; e.z = e.pz = z; e.yaw = e.pyaw = yaw; e.hp = e.maxHp = q.threat > 0 && q.hp > 20 ? Math.round(q.hp * this.tough) : q.hp; e.st = St.Rise; e.t = 0; e.dur = q.rise; e.vx = e.vy = e.vz = 0; e.seen = false; e.token = false;
    e.stun = e.slow = e.burn = e.burnT = e.buff = e.kx = e.kz = e.flash = e.age = 0; e.lastHit = 9; e.a = e.b = e.c = 0; e.wx = x; e.wz = z; e.wt = 0; e.tx = x; e.ty = y; e.tz = z; e.mode = 0; e.phase = 0; e.mark = 0; e.loot = 0; e.nx = 0; e.ny = 1; e.nz = 0; e.hop = 0; e.gait = this.rng.next() * 6; e.aim = 0; e.shield = 1; e.vis = 1; e.prey = 0; e.offNote = 0;
    e.parts = q.parts.map((v) => ({ ...v })); if (q.fly) e.y = e.py = y + q.fly;
    this.emit('spawn', e.x, e.y, e.z, q.rise, e.id, type); return e;
  }
  count(): number { let n = 0; for (const e of this.foes) if (e.alive) n++; return n; }
  countOf(t: EnemyType): number { let n = 0; for (const e of this.foes) if (e.alive && e.type === t) n++; return n; }
  takeToken(e: Enemy): boolean { if (e.token) return true; if (this.tokens >= this.diff.tokens + (this.bright ? 1 : 0) + (this.def.region > 1 ? 1 : 0)) return false; this.tokens++; e.token = true; return true; }
  releaseToken(e: Enemy): void { if (e.token) { e.token = false; this.tokens--; } }

  private separate(): void {
    const f = this.foes; for (let i = 0; i < f.length; i++) { const a = f[i] as Enemy; if (!a.alive || a.type === 'lurker' || a.st === St.Hidden) continue; for (let j = i + 1; j < f.length; j++) { const b = f[j] as Enemy; if (!b.alive || b.type === 'lurker' || b.st === St.Hidden || !!a.def.fly !== !!b.def.fly) continue; const dx = b.x - a.x, dz = b.z - a.z, r = (a.def.radius + b.def.radius) * 1.12, l2 = dx * dx + dz * dz; if (l2 > r * r || l2 < 1e-6 || Math.abs(a.y - b.y) > 2) continue; const l = Math.sqrt(l2), k = (r - l) * 0.25, m = a.def.heavy / (a.def.heavy + b.def.heavy), ux = dx / l, uz = dz / l; this.nudge(a, -ux * k * (1 - m) * 2, -uz * k * (1 - m) * 2); this.nudge(b, ux * k * m * 2, uz * k * m * 2); } }
  }
  /** Moves along the ground if the place is walkable, sliding along one axis otherwise. Returns false when blocked. */
  nudge(e: Enemy, dx: number, dz: number): boolean {
    if (e.def.heavy >= 99 && e.type === 'chorister') return true; if (e.def.fly) { e.x += dx; e.z += dz; return true; }
    if (this.nav.canStep(e.x + dx, e.z + dz, e.y)) { e.x += dx; e.z += dz; return true; }
    if (this.nav.canStep(e.x + dx, e.z, e.y)) { e.x += dx; return false; } if (this.nav.canStep(e.x, e.z + dz, e.y)) { e.z += dz; return false; } return false;
  }

  // ---------------------------------------------------------------- shots, embers, zones
  shoot(kind: Shot['kind'], x: number, y: number, z: number, vx: number, vy: number, vz: number, g: number, r: number, dmg: number, mine: boolean, t: number, home = 0): Shot | null {
    const s = this.shots.find((q) => !q.on); if (!s) return null; s.on = true; s.kind = kind; s.x = s.px = x; s.y = s.py = y; s.z = s.pz = z; s.vx = vx; s.vy = vy; s.vz = vz; s.g = g; s.r = r; s.t = t; s.dmg = dmg; s.mine = mine; s.home = home; s.hp = 1; return s;
  }
  private shotStep(): void {
    const p = this.player;
    for (const s of this.shots) {
      if (!s.on) continue; s.px = s.x; s.py = s.y; s.pz = s.z; s.t -= DT; if (s.t <= 0) { this.endShot(s, false); continue; }
      s.vy -= s.g * DT;
      if (s.kind === 'moth') { const e = this.nearestFoe(s.x, s.y, s.z, 22, null); const tx = e ? e.x : p.p.x + Math.sin(this.time * 2 + s.z) * 1.6, ty = e ? e.y + e.def.height * 0.6 : p.p.y + 2.2, tz = e ? e.z : p.p.z + Math.cos(this.time * 2) * 1.6, l = Math.hypot(tx - s.x, ty - s.y, tz - s.z) || 1, k = damp(5, DT), sp = e ? 11 : 6; s.vx += ((tx - s.x) / l * sp - s.vx) * k; s.vy += ((ty - s.y) / l * sp - s.vy) * k; s.vz += ((tz - s.z) / l * sp - s.vz) * k; if (e && l < 0.7 + e.def.radius) { s.on = false; this.emit('shotend', s.x, s.y, s.z, 1, 0, 'moth'); this.hurtFoe(e, s.dmg, 1, 0, 0, 'moth'); continue; } }
      else if (s.home > 0) { const dx = p.p.x - s.x, dy = p.p.y + 1.1 - s.y, dz = p.p.z - s.z, l = Math.hypot(dx, dy, dz) || 1, sp = Math.hypot(s.vx, s.vy, s.vz), k = s.home * DT; s.vx += (dx / l * sp - s.vx) * k; s.vy += (dy / l * sp - s.vy) * k; s.vz += (dz / l * sp - s.vz) * k; }
      const l = Math.hypot(s.vx, s.vy, s.vz) * DT; if (l < 1e-6) continue; const ux = s.vx * DT / l, uy = s.vy * DT / l, uz = s.vz * DT / l;
      if (s.mine && s.kind === 'pot' && this.rayFoe(s.x, s.y, s.z, ux, uy, uz, l + 0.1, 0.2)) { this.endShot(s, true); continue; }
      if (!s.mine && !p.dead) { const dx = p.p.x - s.x, dy = clamp(s.y, p.p.y + 0.2, p.p.y + 1.6) - s.y, dz = p.p.z - s.z; if (dx * dx + dy * dy + dz * dz < (s.r + 0.36) ** 2) { if (this.damagePlayer(s.dmg, s.x - s.vx, s.z - s.vz, s.kind)) { if (s.kind === 'gob') this.drain(8); } this.endShot(s, true); continue; } }
      if (s.kind !== 'moth' && this.world.ray(s.x, s.y, s.z, ux, uy, uz, l + s.r * 0.5)) { s.x += ux * this.world.hit.t; s.y += uy * this.world.hit.t; s.z += uz * this.world.hit.t; this.endShot(s, true); continue; }
      s.x += s.vx * DT; s.y += s.vy * DT; s.z += s.vz * DT; if (s.y < this.level.killY) s.on = false;
      if (s.kind === 'gob' && s.y < this.water) this.endShot(s, true);
    }
  }
  private endShot(s: Shot, hit: boolean): void {
    s.on = false; this.emit('shotend', s.x, s.y, s.z, hit ? 1 : 0, 0, s.kind); if (!hit) return;
    if (s.kind === 'pot') { this.burst(s.x, s.y, s.z, 4, s.dmg, 0.3, 'pot'); this.zone('glow', s.x, this.floorBelow(s.x, s.y, s.z), s.z, 5, 6, 0); this.encounter.onShot(s.x, s.y, s.z, 0, 1, 0, 0.2, 60); this.zone('fire', s.x, this.floorBelow(s.x, s.y, s.z), s.z, 2, 2.6, 0); }
    if (s.kind === 'gob') { const f = this.world.floor(s.x, s.y + 0.4, s.z, 4); if (f !== null) this.zone('pool', s.x, Math.max(f, this.water), s.z, 2.3, 9, 0); }
  }
  ember(x: number, y: number, z: number, value: number): void {
    let m = this.embers.find((q) => !q.on); if (!m) { m = this.embers[this.rng.int(this.embers.length)] as Ember; } const a = this.rng.next() * 6.283, s = this.rng.range(1.2, 3.6);
    m.on = true; m.x = m.px = x; m.y = m.py = y; m.z = m.pz = z; m.vx = Math.cos(a) * s; m.vz = Math.sin(a) * s; m.vy = this.rng.range(2.5, 5.5); m.t = 16; m.value = value; m.pull = false;
  }
  private emberStep(): void {
    const p = this.player, reach = 3.5 * (1 + 0.6 * this.lv('longreach')) * (p.dashT > 0 ? 1.7 : 1), full = p.light >= Math.min(p.maxLight, this.lightCap) - 0.5; const q = this.encounter.emberPull;
    for (const m of this.embers) {
      if (!m.on) continue; m.px = m.x; m.py = m.y; m.pz = m.z; m.t -= DT; if (m.t <= 0) { m.on = false; continue; }
      const dx = p.p.x - m.x, dy = p.p.y + 0.9 - m.y, dz = p.p.z - m.z, l = Math.hypot(dx, dy, dz);
      if (q && l > reach * 1.4) { const ex = q.x - m.x, ey = q.y - m.y, ez = q.z - m.z, el = Math.hypot(ex, ey, ez); m.vx += ex / el * 26 * DT; m.vy += ey / el * 26 * DT; m.vz += ez / el * 26 * DT; if (el < 2.5) { m.on = false; this.encounter.onEmberLost(); continue; } }
      else if (!m.pull && l < reach && m.t < 15.65 && !p.dead) m.pull = true;
      if (m.pull && !p.dead) {
        const sp = 15 + (15.6 - m.t) * 3, k = damp(12, DT); m.vx += (dx / l * sp - m.vx) * k; m.vy += (dy / l * sp - m.vy) * k; m.vz += (dz / l * sp - m.vz) * k;
        if (l < 0.75) { m.on = false; const wasFull = full; this.gain(m.value); this.heal((0.8 + this.lv('warmhands')) * (wasFull ? 2 : 1)); this.emit('ember', m.x, m.y, m.z, m.value); const h = this.lv('emberhalo'); if (h) { this.haloFill++; if (this.haloFill >= 7 && p.halo < 1 + h) { this.haloFill = 0; p.halo++; this.emit('haloup', p.p.x, p.p.y + 1, p.p.z, p.halo); } } continue; }
      } else { m.vy -= 9 * DT; const f = this.groundAt(m.x, m.y, m.z); if (m.y < f + 0.28) { m.y = f + 0.28; m.vy = Math.abs(m.vy) * 0.35; m.vx *= 0.8; m.vz *= 0.8; } }
      m.x += m.vx * DT; m.y += m.vy * DT; m.z += m.vz * DT;
    }
  }
  private haloFill = 0;
  /** Cheap floor height from the navigation grid, never below the water. */
  groundAt(x: number, y: number, z: number): number { const h = this.nav.height(x, z); return Math.max(Number.isNaN(h) || h > y + 1.5 ? y - 1 : h, this.water); }
  private locked = 0;
  /** True when walkable ground within a few steps can be reached in a straight line. */
  private wayOut(x: number, y: number, z: number): boolean { for (const r of [0.8, 1.6, 2.6, 3.6]) for (let k = 0; k < 16; k++) { const a = k * 0.3927, u = x + Math.cos(a) * r, w = z + Math.sin(a) * r, h = this.nav.height(u, w); if (this.nav.ok(u, w) && h < y + 1.3 && this.world.clear(x, y + 1, z, u, Math.max(h, y) + 1, w)) return true; } return false; }
  /** Burning ground lies on the ground, also when the pot burst on a body or a wall. */
  private floorBelow(x: number, y: number, z: number): number { const g = this.groundAt(x, y, z) + 0.05; return g > y + 0.6 || y - g > 5 ? y : g; }
  zone(kind: Zone['kind'], x: number, y: number, z: number, r: number, t: number, a: number): Zone | null {
    const s = this.zones.find((q) => !q.on); if (!s) return null; s.on = true; s.kind = kind; s.x = x; s.y = y; s.z = z; s.r = r; s.t = s.dur = t; s.a = a; s.hit = false; return s;
  }
  private zoneStep(): void {
    const p = this.player; this.burnTick -= DT; const burn = this.burnTick <= 0; if (burn) this.burnTick = 0.3;
    for (const z of this.zones) {
      if (!z.on) continue; z.t -= DT; if (z.t <= 0) { z.on = false; if (z.kind === 'mark') this.encounter.onMark(z); continue; }
      const l = Math.hypot(p.p.x - z.x, p.p.z - z.z);
      if (z.kind === 'pool') { if (l < z.r * 0.9 && Math.abs(p.p.y - z.y) < 0.9 && z.t < z.dur - 0.3) { this.drain(13 * DT); p.v.x *= 1 - 1.6 * DT; p.v.z *= 1 - 1.6 * DT; if (this.tick % 20 === 0) this.emit('sizzle', p.p.x, p.p.y, p.p.z); } }
      else if (z.kind === 'fire') { if (burn) for (const e of this.foes) if (e.alive && !e.def.fly && Math.hypot(e.x - z.x, e.z - z.z) < z.r + e.def.radius && Math.abs(e.y - z.y) < 1.6) this.ignite(e, 1.2); }
      else if (z.kind === 'ring') { z.r += z.a * DT; if (!z.hit && Math.abs(l - z.r) < 0.45 && p.p.y - z.y < 0.55 && p.p.y - z.y > -1.5) { z.hit = true; this.damagePlayer(16, z.x, z.z, 'ring'); } }
    }
  }
  /** Rotating beam of darkness around the level centre; anything solid gives cover. */
  private beamStep(): void {
    if (!this.def.beam || this.beamOn <= 0) { this.beamHit = Math.max(0, this.beamHit - DT); return; }
    this.beamAngle += this.beamOn * DT; if (this.beamAngle > Math.PI) this.beamAngle -= Math.PI * 2;
    const c = this.level.center, p = this.player, dx = p.p.x - c.x, dz = p.p.z - c.z, l = Math.hypot(dx, dz); let inside = false;
    if (l > 3) { const a = Math.atan2(dx, dz); for (let k = 0; k < 2; k++) { let q = a - this.beamAngle - k * Math.PI; while (q > Math.PI) q -= Math.PI * 2; while (q < -Math.PI) q += Math.PI * 2; if (Math.abs(q) * l < 1.7 && Math.abs(q) < 1.2) inside = true; } }
    if (inside && !this.world.clear(c.x + dx / l * 3, p.p.y + 1.1, c.z + dz / l * 3, p.p.x, p.p.y + 1.1, p.p.z)) inside = false;
    if (inside && !p.dead && p.inv <= 0) { this.beamHit = 0.4; this.drain(40 * DT); if (this.tick % 15 === 0) this.damagePlayer(7, c.x, c.z, 'beam', true); } else this.beamHit = Math.max(0, this.beamHit - DT);
  }
  /** Fingerprint of everything that matters, for the frame-rate test. */
  hash(): number { let h = this.rng.state(); const mix = (v: number): void => { h = Math.imul(h ^ (Math.round(v * 1e4) | 0), 16777619) >>> 0; }; const p = this.player; mix(p.p.x); mix(p.p.y); mix(p.p.z); mix(p.hp); mix(p.light); for (const e of this.foes) if (e.alive) { mix(e.x); mix(e.z); mix(e.hp); mix(e.st); } return h; }
}
export const upgradeById = (id: string): (typeof UPGRADES)[number] | undefined => UPGRADES.find((u) => u.id === id);
