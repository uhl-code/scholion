import { Vector3 } from 'three';
import { clamp, sat } from '../core/math.ts';
import type { MovingBox } from '../world/collision.ts';
import type { V3 } from '../world/builder.ts';
import type { EnemyType, RosterItem } from './data.ts';
import type { Beacon, Enemy, Zone } from './state.ts';
import { St } from './state.ts';
import type { Sim } from './sim.ts';
import { inView } from './enemies.ts';
import { breakSong, MARK } from './bosses.ts';

export interface Marker { x: number; y: number; z: number; kind: 'beacon' | 'goal' | 'wisp' | 'thief' | 'chime' | 'bell' | 'lens' | 'foe'; on: boolean; v: number }
/** Runs one encounter: spawning, objective, end. */
export class Encounter {
  private s: Sim; done = false; doneT = 0; progress = 0; step = 0; need = 1; have = 0; mercy = 2; t = 0; killed = 0; spawned = 0; private next = 1.5; private seg: number[] = [0]; pathLen = 0;
  /** Text key of the current objective. */
  key: string; readonly markers: Marker[] = []; readonly goal = new Vector3(); emberPull: V3 | null = null; verse = 0; giant: Enemy | null = null; private quietT = 0; private station = 0; private wait = 0; ps = 0; private bridge: number[] = []; private hinted = new Set<string>(); private shuf = 0;
  constructor(s: Sim) {
    this.s = s; const d = s.def; this.key = d.type; const pts = s.level.path; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1] as V3, b = pts[i] as V3; this.pathLen += Math.hypot(b.x - a.x, b.z - a.z); this.seg.push(this.pathLen); }
    for (let i = 0; i < 10; i++) this.markers.push({ x: 0, y: 0, z: 0, kind: 'beacon', on: false, v: 0 });
    this.need = d.type === 'waves' ? Math.round(d.count * s.diff.count * s.threat) : d.count; const p = s.player.p; this.goal.set(p.x, p.y, p.z);
    if (d.type === 'blackout') s.lightCap = 16;
    if (d.type === 'flee') { s.chase.on = true; s.chase.s = -16; this.wait = 2.5; }
    if (d.type === 'escort') { const a = this.at(2); Object.assign(s.wisp, { on: true, x: a.x, y: a.y + 1.3, z: a.z, px: a.x, py: a.y + 1.3, pz: a.z, glow: 100, s: 2 }); this.need = 1; }
    if (d.beam && d.type !== 'boss') s.beamOn = 0.34;
    if (d.type === 'cross') { s.world.boxes.forEach((b) => { if (b.def.kind === 'bridge') { b.on = false; b.shown = 0; } }); s.navDirty = true; s.nav.refresh(); this.need = d.count; }
    if (d.type === 'boss' && d.boss) { const c = s.level.spawns.find((q) => q.tag === 'boss') ?? s.level.center; this.giant = s.spawn(d.boss, c.x, c.y, c.z, Math.atan2(p.x - c.x, p.z - c.z)); }
    if (d.type === 'boss' && d.boss === 'quench') for (const b of s.beacons) b.active = false;
    if (d.opening) { this.next = 1e9; this.key = 'opening'; this.need = Math.round(d.count * s.diff.count); s.player.light = 55; }
  }
  /** Point on the path at distance s. */
  private tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
  at(d: number): { x: number; y: number; z: number; dx: number; dz: number } {
    const pts = this.s.level.path; let i = 1; while (i < pts.length - 1 && d > (this.seg[i] as number)) i++; const a = pts[i - 1], b = pts[i], o = this.tmp; if (!a || !b) return o; const l0 = this.seg[i - 1] as number, l = (this.seg[i] as number) - l0 || 1, k = d < 0 ? d / l : Math.min(1, (d - l0) / l);
    o.x = a.x + (b.x - a.x) * k; o.y = a.y + (b.y - a.y) * Math.max(0, k); o.z = a.z + (b.z - a.z) * k; o.dx = (b.x - a.x) / l; o.dz = (b.z - a.z) / l; return o;
  }
  /** Distance along the path of the point closest to the player. */
  private project(x: number, z: number): number {
    const pts = this.s.level.path; let best = 0, bd = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1] as V3, b = pts[i] as V3, dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, k = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1), d = Math.hypot(a.x + dx * k - x, a.z + dz * k - z); if (d < bd) { bd = d; best = (this.seg[i - 1] as number) + Math.sqrt(l2) * k; } } return best;
  }
  hint(k: string): void { if (this.hinted.has(k)) return; this.hinted.add(k); const p = this.s.player.p; this.s.emit('hint', p.x, p.y, p.z, 0, 0, k); }

  tick(dt: number): void {
    const s = this.s, d = s.def, p = s.player; this.t += dt; for (const m of this.markers) m.on = false;
    if (this.done) { this.doneT += dt; return; }
    for (const b of s.beacons) if (b.hold > 0) b.hold -= dt; for (const b of s.bells) { b.cool -= dt; b.swing *= 1 - dt * 0.7; }
    if (this.verse > 0) { this.verse -= dt; s.lightCap = 42; if (this.verse <= 0) s.lightCap = 999; }
    if (p.dead) return;
    if (s.dark && this.t > 8 && d.region === 0) this.hint('dark'); if (s.bright && this.t > 22 && d.region === 0) this.hint('bright');
    this.boxes(dt); this[d.type](dt); this.spawner(dt); if (s.tick % 30 === 0) this.free();
  }
  /** A walker that has been caught somewhere out of sight for a while comes from another side: no fight may hang on it, not even on a false lantern that waits in disguise on an island long left. */
  private free(): void {
    const s = this.s, p = s.player.p, last = s.foes.filter((e) => e.alive).length === 1; for (const e of s.foes) {
      if (!e.alive || e.def.fly || e.def.heavy >= 99 || e.st !== St.Move || e.type === 'lurker' || e.type === 'stiller' || (e.type === 'falselantern' && e.mode === 0 && !last) || Math.hypot(e.x - e.wx, e.z - e.wz) > 0.8 || (Math.hypot(e.x - p.x, e.z - p.z) < 5 && Math.abs(e.y - p.y) < 1.5)) { e.wx = e.x; e.wz = e.z; e.wt = 0; continue; }
      const pit = Math.abs(e.y - p.y) >= 1.5 && Math.hypot(e.x - p.x, e.z - p.z) < 5; /* fallen off the pier, right below the player */ e.wt += 0.5; if (pit ? e.wt < 4 : e.wt < 8 || inView(s, e.x, e.y + 1, e.z, 0.9)) continue; const q = this.place(s.def.type === 'cross' ? `i${this.step}` : ''); e.wt = 4; if (q) { s.emit('vanish', e.x, e.y, e.z, 1, 0, e.type); e.x = e.px = e.wx = q.x; e.y = e.py = q.y; e.z = e.pz = e.wz = q.z; e.vx = e.vz = 0; e.wt = 0; e.st = St.Rise; e.t = 0; e.dur = e.def.rise; s.emit('spawn', e.x, e.y, e.z, e.def.rise, e.id, e.type); }
    }
  }
  private finish(): void {
    const s = this.s; if (this.done) return; this.done = true; this.progress = 1; s.chase.on = false; s.beamOn = 0; this.emberPull = null; s.gravity = s.def.lowGravity ? 0.42 : 1; s.lightCap = 999; s.tideHold = 0; s.emit('cleared', s.player.p.x, s.player.p.y, s.player.p.z, 0, 0, s.def.type);
    for (const e of s.foes) if (e.alive) { e.alive = false; s.releaseToken(e); s.emit('kill', e.x, e.y, e.z, e.yaw, e.def.height, e.type, 0, e.id, 1); } for (const q of s.shots) q.on = false; for (const z of s.zones) if (z.kind !== 'glow') z.on = false; for (const m of s.embers) if (m.on) m.pull = true; s.gain(30); s.heal(40);
  }
  private mark(i: number, x: number, y: number, z: number, kind: Marker['kind'], v = 0): void { const m = this.markers[i]; if (m) { m.on = true; m.x = x; m.y = y; m.z = z; m.kind = kind; m.v = v; } }

  // ---- spawning
  private pick(): RosterItem | null { const s = this.s, r = s.def.roster.filter((q) => (q.max === undefined || s.countOf(q.t) < q.max) && (s.def.type !== 'heist' || q.t !== 'thief')); let w = 0; for (const q of r) w += q.w; let k = s.rng.next() * w; for (const q of r) { k -= q.w; if (k <= 0) return q; } return r[0] ?? null; }
  /** Picks a fair place: reachable, not too close, preferably outside the view. */
  private place(tag = ''): V3 | null {
    const s = this.s, p = s.player.p, all = s.level.spawns; let best: V3 | null = null, bs = 1e9;
    for (let i = 0; i < 9; i++) { const q = all[s.rng.int(all.length)]; if (!q || q.tag === 'boss' || (tag && q.tag !== tag) || (!tag && q.tag.startsWith('i'))) continue; const l = Math.hypot(q.x - p.x, q.z - p.z); if (l < 7.5 || Math.abs(q.y - p.y) > 9) continue; const c = s.nav.cell(q.x, q.z); if (c < 0 || (s.flowP[c] as number) === 65535) continue; const v = Math.abs(l - 15) + (l < 13 && inView(s, q.x, q.y + 1, q.z, 0.8) ? 14 : 0) + (s.def.opening && l >= 13 && !inView(s, q.x, q.y + 1, q.z, 0.7) ? 8 : 0) + s.rng.next() * 7; if (v < bs) { bs = v; best = q; } }
    return best;
  }
  add(t: EnemyType, at?: V3): Enemy | null {
    const s = this.s, p = s.player.p; if (t === 'lurker') { const per = s.level.perches; let b: V3 | null = null, bd = 1e9; for (let i = 0; i < 5 && per.length; i++) { const q = per[s.rng.int(per.length)] as V3, l = Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 13); if (l < bd) { bd = l; b = q; } } if (!b) return null; const e = s.spawn(t, b.x, b.y, b.z); if (e) e.b = -1; return e; }
    const tag = s.def.type === 'cross' ? `i${this.step}` : t === 'chorister' ? 'sing' : '', q = at ?? this.place(tag) ?? (tag === 'sing' ? this.place() : null); if (!q) return null;
    if (t === 'moth') { let e: Enemy | null = null; for (let i = 0; i < 3; i++) e = s.spawn(t, q.x + s.rng.range(-1.5, 1.5), q.y + 1, q.z + s.rng.range(-1.5, 1.5)); return e; }
    let x = q.x + s.rng.range(-0.6, 0.6), z = q.z + s.rng.range(-0.6, 0.6); const jc = s.nav.cell(x, z); if (jc < 0 || s.flowP[jc] === 65535 || Math.abs(s.nav.height(x, z) - q.y) > 0.7) { x = q.x; z = q.z; }
    const e = s.spawn(t, x, q.y, z, Math.atan2(p.x - x, p.z - z)); if (e && s.wisp.on && s.rng.next() < 0.5) e.prey = 1; return e;
  }
  private spawner(dt: number): void {
    const s = this.s, d = s.def; if (d.type === 'waves' && this.spawned >= this.need) return; if (d.type === 'cross' && this.killed >= this.quota()) return;
    this.next -= dt; if (this.next > 0) return; const cap = Math.round(d.alive * s.diff.count * Math.min(1.6, s.threat) * (d.type === 'boss' ? 0.8 : 1)), n = s.count() - (this.giant ? 1 : 0);
    // The director waits longer when the player is in trouble and hurries when nothing happens.
    if (n >= cap || (n > cap * 0.5 && s.tension > 0.8)) { this.next = 0.6; return; } const it = this.pick(); if (!it) { this.next = 1; return; }
    // They come in small groups as long as the place is half empty: a crowd is what makes room worth something.
    const size = d.type === 'boss' || d.type === 'blackout' || it.t !== 'husk' || this.t < 6 && d.region === 0 ? 1 : n < cap * 0.6 ? 2 + s.rng.int(2) : 1;
    for (let i = 0; i < size; i++) if (this.add(it.t)) this.spawned += it.t === 'moth' ? 3 : 1; const base = d.type === 'boss' ? 8 : d.type === 'flee' ? 1.3 : d.type === 'blackout' ? 4 : n < cap * 0.35 ? 0.7 : 1.5; this.next = (base * (0.75 + s.tension * 0.9)) / Math.min(1.5, s.threat);
  }
  private quota(): number { return ([16, 20, 24][this.step] ?? 0) + (this.s.def.region === 3 ? 4 : 0); }

  // ---- encounter types
  private openT = 0;
  waves(dt: number): void {
    const s = this.s, p = s.player;
    if (s.def.opening && this.step < 4) { // The first minute teaches by situations, one at a time.
      this.openT += dt; this.progress = 0; const L = s.level, b = s.beacons[0];
      const front = (dist: number, side: number): V3 => { // The nearest reachable place around the view direction.
        for (const da of [0, 0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.2, -2.2, 3.1]) { const y = p.yaw + da, c = s.nav.nearest(p.p.x - Math.sin(y) * dist + Math.cos(y) * side, p.p.z - Math.cos(y) * dist - Math.sin(y) * side, 3); if (c >= 0 && (s.flowP[c] as number) < 250) return { x: s.nav.cx(c), y: s.nav.height(s.nav.cx(c), s.nav.cz(c)), z: s.nav.cz(c) }; }
        return L.start; };
      if (this.step === 0) { if (this.openT > 0.4) this.hint('move'); if (this.openT > 1.6) { this.step = 1; const e = this.add('husk', front(10, 0)); if (e) e.seen = true; this.openT = 0; } }
      else if (this.step === 1) { if (this.openT > 0.8) this.hint('fire'); if (this.killed >= 1) { this.hint('embers'); this.step = 2; this.openT = 0; } }
      else if (this.step === 2) { if (this.openT > 2.2 && this.openT - dt <= 2.2) { this.add('husk', front(11, 3)); this.add('husk', front(11, -3)); this.hint('dash'); } if (this.openT > 3 && this.killed >= 3) { this.step = 3; this.openT = 0; this.key = 'great'; this.hint('beacon'); s.gain(25); } }
      else if (this.step === 3 && b) { this.mark(0, b.x, b.y + 1.4, b.z, 'beacon', b.fuel / b.need); this.goal.set(b.x, b.y, b.z); if (b.lit) { this.step = 4; this.next = 3.2; s.emit('reveal', b.x, b.y, b.z); this.killed = 0; this.key = 'waves'; this.hint('reveal'); } else if (this.openT > 9 && s.count() < 2) { this.add('husk'); this.openT = 4; } }
      this.have = 0; return;
    }
    this.have = Math.min(this.need, this.killed); this.progress = this.have / this.need; if (this.killed >= this.need || (this.spawned >= this.need && s.count() === 0)) this.finish();
    // Nobody has to search the halls for the last of them.
    if (this.spawned >= this.need && s.count() <= 3) { let n = 0, near = 1e9; for (const e of s.foes) if (e.alive && e.def.threat > 0) { this.mark(n++, e.x, e.y + e.def.height, e.z, 'foe'); const l = Math.hypot(e.x - p.p.x, e.z - p.p.z); if (l < near) { near = l; this.goal.set(e.x, e.y, e.z); } } }
    // The archive rearranges itself between waves.
    if (s.def.region === 2) { this.shuf += dt; if (this.shuf > 24) { this.shuf = 0; this.shuffle(); } }
  }
  kindle(dt: number): void {
    const s = this.s, p = s.player.p; let lit = 0, near: Beacon | null = null, nd = 1e9;
    s.beacons.forEach((b, i) => { if (b.lit) { lit++; return; } const l = Math.hypot(b.x - p.x, b.z - p.z), wet = s.water > b.y + 0.2; this.mark(i, b.x, b.y + 1.4, b.z, 'beacon', b.fuel / b.need); if (l < nd && !wet) { nd = l; near = b; } if (b.fuel >= b.need) { if (l < 15) b.catching += dt; if (b.catching > 17) this.light(b); } });
    this.need = s.beacons.length; this.have = lit; const f = s.beacons.reduce((a, b) => a + (b.lit ? 1 : 0.35 * sat(b.fuel / b.need) + 0.6 * sat(b.catching / 17)), 0); this.progress = f / Math.max(1, this.need); const g = near as Beacon | null; if (g) this.goal.set(g.x, g.y, g.z); if (this.t > 1.6) this.hint('kindle'); this.key = g && g.fuel >= g.need && nd < 15 ? 'catch' : 'kindle';
    if (s.def.region === 2) { this.shuf += dt; if (this.shuf > 21) { this.shuf = 0; this.shuffle(); } } if (lit >= this.need) this.finish();
  }
  private light(b: Beacon): void { const s = this.s; b.lit = true; s.emit('beaconlit', b.x, b.y, b.z); for (let i = 0; i < 6; i++) s.ember(b.x, b.y + 1.6, b.z, 5); s.burst(b.x, b.y, b.z, 7, 30, 1.2, 'beacon'); }
  hold(dt: number): void {
    if (this.t > 1.6) this.hint('hold');
    const s = this.s, p = s.player.p, b = s.beacons[Math.min(this.step, s.beacons.length - 1)]; if (!b) { this.finish(); return; } const T = s.def.time ?? 60, l = Math.hypot(b.x - p.x, b.z - p.z); this.need = Math.min(s.def.count, s.beacons.length); this.have = this.step; this.mark(0, b.x, b.y + 1.4, b.z, 'beacon', this.progress); this.goal.set(b.x, b.y, b.z);
    let foes = 0; for (const e of s.foes) if (e.alive && e.st !== St.Rise && !e.def.fly && Math.hypot(e.x - b.x, e.z - b.z) < 3) foes++; b.active = l < 7.5 && Math.abs(p.y - b.y) < 4;
    if (b.active) b.fuel += (dt / T) * (foes ? 0.35 : 1); /* enemies in the circle slow it, but never stop it: no stalemate */ else if (!b.active) b.fuel = Math.max(Math.floor(b.fuel * 4 + 1e-6) / 4, b.fuel - (dt / T) * 0.25); /* quarters stay */ this.progress = sat(b.fuel); if (b.active && s.tick % 60 === 0 && s.player.light < 60) s.gain(4); // its circle keeps the lantern alive
    if (b.fuel >= 1) { b.fuel = b.need; this.light(b); this.step++; if (this.step >= this.need) this.finish(); else s.emit('stage', b.x, b.y, b.z, this.step); }
  }
  /** Last place on the way of the flight, and for how long the player has been far below it. */
  private onWay = 0; private below = 0;
  flee(dt: number): void {
    const s = this.s, c = s.chase, p = s.player; this.ps = this.project(p.p.x, p.p.z);
    // Off the way and far below it: the fall ends where the player last stood on the way.
    { const w = this.at(this.ps), d = p.p.y - w.y; if (Math.abs(d) < 2.2 && !p.airborne && Math.hypot(w.x - p.p.x, w.z - p.p.z) < 4) { if (this.ps < this.onWay + 12 || this.onWay === 0) this.onWay = this.ps; this.below = 0; } else if (d < -4) this.below += dt; else this.below = 0; if (this.below > 0.9) { this.below = 0; const q = this.at(Math.max(0, this.onWay - 1)); p.safeX = q.x; p.safeY = q.y; p.safeZ = q.z; p.p.y = s.level.killY - 1; return; } } const end = this.pathLen - 3; this.progress = sat(this.ps / end); this.have = 0; this.need = 0; const g = this.at(Math.min(end, this.ps + 9)); this.goal.set(g.x, g.y, g.z); const f = this.at(this.pathLen); this.mark(0, f.x, f.y + 1.6, f.z, 'goal');
    const half = this.pathLen * 0.5, gap = this.ps - c.s; this.wait -= dt;
    // Halfway the way is barred for a while: a stand against the crowd while it listens.
    if (this.step === 0 && this.ps > half - 4) { this.step = 1; this.killed = 0; this.next = 0.3; this.quietT = 70; s.emit('stage', p.p.x, p.p.y, p.p.z, 1, 0, 'stand'); }
    if (this.step === 1) { this.key = 'stand'; this.need = Math.round(26 * s.diff.count); this.have = Math.min(this.need, this.killed); this.quietT -= dt; const hold = half - 24; if (c.s < hold) c.s += 3 * dt; if (this.killed >= this.need || this.quietT <= 0) { this.step = 2; this.key = 'flee'; s.world.boxes.forEach((b, i) => { if (b.def.kind === 'gate') s.setBox(i, b.def.x, b.def.y - b.def.h - 0.5, b.def.z, 4); }); s.emit('stage', p.p.x, p.p.y, p.p.z, 2, 0, 'gate'); } }
    else if (this.wait <= 0) c.s += (gap > 24 ? 9.5 : gap > 13 ? 6.4 : gap > 6 ? 5.6 : 4.9) * (s.difficulty === 'ember' ? 0.88 : s.difficulty === 'ash' ? 1.07 : 1) * dt;
    const a = this.at(c.s); c.x = a.x; c.y = a.y; c.z = a.z; c.dx = a.dx; c.dz = a.dz; if (gap < 1.6 && p.inv <= 0 && this.wait <= 0) { if (s.damagePlayer(30, a.x, a.z, 'undertow')) { p.v.x = a.dx * 17; p.v.z = a.dz * 17; p.v.y = 5; c.s -= 7; } }
    for (const e of s.foes) if (e.alive && e.def.heavy < 9 && this.project(e.x, e.z) < c.s - 0.5) { e.alive = false; s.releaseToken(e); s.emit('vanish', e.x, e.y, e.z, 1, 0, e.type); } if (this.ps >= end) this.finish();
  }
  hunt(dt: number): void {
    const s = this.s; this.have = this.step; this.progress = this.step / this.need; let saint: Enemy | null = null; for (const e of s.foes) if (e.alive && e.mark === 1) saint = e; if (this.t > 1) this.hint('hunt');
    if (!saint) { this.quietT -= dt; if (this.quietT <= 0 && s.count() >= 3) { const e = this.add('husk'); if (e) { e.mark = 1; e.hp = e.maxHp = 230; e.loot = 40; this.quietT = 3.5; } } } else { const e = saint as Enemy; this.goal.set(e.x, e.y, e.z); if (e.mode === 1) this.mark(0, e.x, e.y + 2.4, e.z, 'thief'); }
  }
  heist(dt: number): void {
    const s = this.s; this.have = this.step; this.progress = this.step / this.need; let n = 0, best = 1e9; s.foes.forEach((e) => { if (e.alive && e.mark === 2) { this.mark(n, e.x, e.y + 1.9, e.z, 'thief'); n++; const l = Math.hypot(e.x - s.player.p.x, e.z - s.player.p.z); if (l < best) { best = l; this.goal.set(e.x, e.y, e.z); } } });
    this.quietT -= dt; if (n < Math.min(2, this.need - this.step) && this.quietT <= 0) { const e = this.add('thief'); if (e) { e.mark = 2; e.mode = 1; e.loot = 36; e.seen = true; e.hp = e.maxHp = 70; this.quietT = 2; } }
  }
  escort(dt: number): void {
    const s = this.s, w = s.wisp, p = s.player.p, l = Math.hypot(w.x - p.x, w.z - p.z); w.px = w.x; w.py = w.y; w.pz = w.z; this.mark(0, w.x, w.y + 0.9, w.z, 'wisp', w.glow / 100); this.goal.set(w.x, p.y, w.z);
    let foes = 0; for (const e of s.foes) if (e.alive && e.st !== St.Rise && Math.hypot(e.x - w.x, e.z - w.z) < 2.3) foes++; const stops = [0.28, 0.56, 0.82], stop = stops[this.station]; this.need = 0;
    if (this.t > 1.6) this.hint('escort'); if (w.glow <= 0) { this.key = 'wispout'; this.hint('wispout'); } else { this.key = 'escort'; w.glow = Math.min(100, w.glow + dt * (foes ? 0 : 3));
      if (this.wait > 0) { if (l < 14) this.wait -= dt; } else if (l < 10.5 && !foes) { w.s += dt * (l < 5 ? 2.1 : 1.7); if (stop !== undefined && w.s > this.pathLen * stop) { this.station++; this.wait = 13; s.emit('stage', w.x, w.y, w.z, this.station, 0, 'station'); } } }
    const a = this.at(w.s); w.x = a.x; w.z = a.z; w.y = a.y + 1.35 + Math.sin(this.t * 1.7) * 0.16; this.progress = sat(w.s / (this.pathLen - 1)); if (s.tick % 24 === 0) s.nav.flow(s.flowG, w.x, w.z); if (w.glow > 0 && l < 5 && s.tick % 60 === 0) s.gain(2); if (w.s >= this.pathLen - 1) this.finish();
  }
  blackout(dt: number): void {
    const s = this.s, p = s.player.p, b = s.beacons[this.step]; this.need = Math.min(s.def.count, s.beacons.length); this.have = this.step; this.progress = this.step / this.need; this.hint('blackout'); if (!b) { this.finish(); return; } this.goal.set(b.x, b.y, b.z); this.quietT -= dt; const l = Math.hypot(b.x - p.x, b.z - p.z);
    if (this.quietT <= 0) { this.quietT = l < 9 ? 1.1 : 2.1; s.emit('chime', b.x, b.y + 1.2, b.z, sat(1 - l / 46), this.step); }
    if (l < 2.3 && Math.abs(p.y - b.y) < 3) { this.step++; this.light(b); s.lightCap = 16 + this.step * 5; s.player.light = Math.min(s.player.light + 12, s.lightCap); if (this.step >= this.need) this.finish(); else this.quietT = 1.8; }
  }
  cross(dt: number): void {
    const s = this.s, p = s.player.p, q = this.quota(), island = s.level.path[this.step + 1]; this.have = Math.min(q, this.killed); this.need = q; this.progress = (this.step + sat(this.killed / Math.max(1, q)) * 0.7) / 3; void dt;
    if (this.killed < q) { this.key = 'cross'; const c = s.level.path[this.step]; let n: Enemy | null = null; for (const e of s.foes) if (e.alive) n = e; if (n) this.goal.set(n.x, n.y, n.z); else if (c) this.goal.set(c.x, c.y, c.z); return; }
    // The way is free. In the archive a lamp must be lit first, then the bridge stands for a while.
    this.key = 'bridge'; const lamp = s.beacons[this.step]; if (s.level.region === 2 && lamp) { if (lamp.hold <= 0 && !this.bridge.includes(this.step)) { this.mark(1, lamp.x, lamp.y + 1.2, lamp.z, 'beacon', lamp.fuel / lamp.need); this.goal.set(lamp.x, lamp.y, lamp.z); this.key = 'crosslamp'; this.hint('bridge'); } } else if (!this.bridge.includes(this.step)) this.raise(this.step);
    if (island) { if (this.bridge.includes(this.step)) { this.mark(0, island.x, island.y + 1.6, island.z, 'goal'); this.goal.set(island.x, island.y, island.z); } const from = s.level.path[this.step], l = Math.hypot(island.x - p.x, island.z - p.z);
      // Anywhere on the next island counts, so that nobody stands there while the way back dissolves.
      if ((l < 6.5 || (l < 10.8 && from && Math.abs(island.y - p.y) < 1.2 && Math.hypot(from.x - p.x, from.z - p.z) > l + 5)) && Math.abs(island.y - p.y) < 3) { this.raise(this.step); this.step++; this.killed = 0; this.next = 1; /* the way back stays, so that nobody is cut off */ if (this.step >= 3) { this.finish(); return; } s.emit('stage', p.x, p.y, p.z, this.step); } }
  }
  private raise(g: number): void { const s = this.s; if (!this.bridge.includes(g)) this.bridge.push(g); s.world.boxes.forEach((b) => { if (b.def.kind === 'bridge' && b.def.group === g) { b.on = true; b.solid = true; b.state = 0; } }); s.navDirty = true; const l = s.level.path[g + 1]; if (l) s.emit('bridge', l.x, l.y, l.z, g); }
  boss(dt: number): void {
    void dt;
    const s = this.s, b = this.giant; this.need = 0; if (!b) return; if (!b.alive) { if (b.type === 'tidewright') s.tideHold = 0; this.progress = 1; this.finish(); return; } this.progress = 1 - b.hp / b.maxHp; this.goal.set(b.x, s.player.p.y, b.z);
    if (b.type === 'cantor' && b.shield) s.bells.forEach((q, i) => { if (q.cool <= 0) this.mark(i, q.x, q.y, q.z, 'bell'); });
    if (b.type === 'index') { if (this.t > 2) this.hint('index'); if (b.shield) s.beacons.forEach((q, i) => { if (q.hold <= 0) this.mark(i, q.x, q.y + 1.2, q.z, 'beacon', q.fuel / q.need); }); } if (b.type === 'cantor' && this.t > 2) this.hint('cantor'); if (b.type === 'quench' && b.phase < 3 && this.t > 2) this.hint('beam');
    if (b.phase === 3) { this.key = 'lens'; let lit = 0, nd = 1e9; const p = s.player.p; s.beacons.forEach((q, i) => { if (q.lit) { lit++; return; } this.mark(i, q.x, q.y + 1.3, q.z, 'lens', q.fuel / q.need); const l = Math.hypot(q.x - p.x, q.z - p.z); if (l < nd) { nd = l; this.goal.set(q.x, q.y, q.z); } }); this.have = lit; this.need = s.beacons.length; this.progress = lit / Math.max(1, this.need); if (lit >= this.need) { s.kill(b, 'lens'); this.finish(); } }
  }
  lensStage(): void { for (const b of this.s.beacons) { b.active = true; b.need = 34; b.fuel = 0; } this.emberPull = null; this.hint('lens'); this.s.gain(60); }

  // ---- moving architecture
  private boxes(dt: number): void {
    const s = this.s, g = s.world.groundBox; for (const b of s.world.boxes) {
      const k = b.def.kind; b.shown += ((b.on ? 1 : 0) - b.shown) * Math.min(1, dt * 5);
      if (k === 'slab' && b.on) { if (b === g && b.state === 0) { b.state = 1; b.t = 0; s.emit('crack', b.x, b.y, b.z); } if (b.state === 1) { b.t += dt; b.load = sat(b.t / 1.15); if (b.t > 1.15) { b.state = 2; b.t = 0; b.solid = false; b.ty = b.def.y - 16; b.speed = 13; s.emit('collapse', b.x, b.y, b.z); } } else if (b.state === 2) { b.t += dt; if (b.t > 5) { b.state = 0; b.load = 0; b.solid = true; b.y = b.py = b.ty = b.def.y; } } }
      if (k === 'bridge' && b.on && b.def.group < this.step) b.load = 0; else if (k === 'bridge' && b.on && s.level.region === 2) { const q = s.beacons[b.def.group]; if (q) { b.load = q.hold > 0 ? sat(1 - q.hold / 4) : 1; if (q.hold <= 0) { b.on = false; s.navDirty = true; const i = this.bridge.indexOf(b.def.group); if (i >= 0) this.bridge.splice(i, 1); } } }
      if (k === 'lift' && b.on) { b.t += dt; b.ty = b.def.y + (Math.sin(b.t * 0.7 + b.def.group) * 0.5 + 0.5) * 3; b.speed = 2.4; }
    }
  }
  /** The archive moves: shelves sink and others rise, never on top of the player. */
  shuffle(): void {
    const s = this.s, p = s.player.p; let n = 0; s.world.boxes.forEach((b, i) => { if (b.def.kind !== 'shelf') return; const down = b.ty < b.def.y - 0.5; if (!down && s.rng.next() < 0.45) { s.setBox(i, b.def.x, b.def.y - b.def.h - 0.3, b.def.z, 2.6); n++; } else if (down && !(Math.abs(p.x - b.x) < b.hw + 1.6 && Math.abs(p.z - b.z) < b.hd + 1.6)) { let ok = true; for (const e of s.foes) if (e.alive && Math.abs(e.x - b.x) < b.hw + 0.7 && Math.abs(e.z - b.z) < b.hd + 0.7) ok = false; if (ok) { s.setBox(i, b.def.x, b.def.y, b.def.z, 2.6); n++; } } }); if (n) s.emit('shuffle', p.x, p.y, p.z, n);
  }

  // ---- reactions
  onKill(e: Enemy): void {
    const s = this.s; this.killed++; if (e.type === 'thief') s.tally.thieves++;
    if (e.mark === 1 && s.def.type === 'hunt') { this.step++; s.emit('stage', e.x, e.y, e.z, this.step); if (this.step >= this.need) this.finish(); }
    if (e.mark === 2) { this.step++; s.emit('stage', e.x, e.y, e.z, this.step); if (this.step >= this.need) this.finish(); }
  }
  onEmberLost(): void { const b = this.giant; if (b?.alive) b.hp = Math.min(b.maxHp, b.hp + 4); }
  onMark(z: Zone): void {
    const s = this.s, p = s.player, l = Math.hypot(p.p.x - z.x, p.p.z - z.z); s.emit('marked', z.x, z.y, z.z, z.r, z.a); if (l < z.r + 0.2 && p.p.y - z.y < 2.2) { const dmg = z.a === MARK.slam ? 28 : z.a === MARK.stab ? 21 : 18; if (s.damagePlayer(dmg, z.x, z.z, 'mark')) { const k = 9 / Math.max(0.6, l); p.v.x += (p.p.x - z.x) * k; p.v.z += (p.p.z - z.z) * k; p.v.y = 4; } }
  }
  onFlare(r: number): void { const s = this.s, p = s.player.p; for (const b of s.beacons) if (!b.lit && Math.hypot(b.x - p.x, b.z - p.z) < r) this.feed(b, 40); if (s.wisp.on && s.wisp.glow <= 0 && Math.hypot(s.wisp.x - p.x, s.wisp.z - p.z) < r) this.rewisp(); }
  onBurst(x: number, y: number, z: number, r: number): void { void y; for (const b of this.s.beacons) if (!b.lit && Math.hypot(b.x - x, b.z - z) < r) this.feed(b, 30); }
  onBoxShot(b: MovingBox): void { if (b.def.kind === 'crate' && b.on) { b.on = false; b.solid = false; this.s.navDirty = true; this.s.emit('crate', b.x, b.y, b.z); this.s.ember(b.x, b.y, b.z, 6); this.s.ember(b.x, b.y, b.z, 6); } }
  private rewisp(): void { const w = this.s.wisp; w.glow = 45; this.s.emit('beaconlit', w.x, w.y - 1, w.z); }
  private feed(b: Beacon, dmg: number): void {
    const s = this.s, t = s.def.type; if (s.water > b.y + 0.4 && !b.lit) this.hint('wet'); if (!b.active || b.lit || s.water > b.y + 0.4) return;
    if (t === 'cross' || (t === 'boss' && s.def.boss === 'index')) { if (b.hold > 0) return; b.fuel += Math.max(4, dmg * 0.7); s.emit('feed', b.x, b.y + 1.2, b.z, b.fuel / b.need); if (b.fuel >= b.need) { b.fuel = 0; b.hold = t === 'cross' ? 15 : 10; s.emit('beaconlit', b.x, b.y, b.z, 1); if (t === 'cross') { const i = s.beacons.indexOf(b); if (i === this.step && this.killed >= this.quota()) this.raise(i); else b.hold = 0; } } return; }
    if (t !== 'kindle' && !(t === 'boss' && this.giant?.phase === 3) && !s.def.opening) return;
    if (s.def.opening && this.step < 3) return; if (b.fuel >= b.need) return;
    b.fuel = Math.min(b.need, b.fuel + Math.max(2, dmg * 0.3)); s.emit('feed', b.x, b.y + 1.2, b.z, b.fuel / b.need); if (b.fuel >= b.need) { if (t === 'kindle') { s.emit('catch', b.x, b.y, b.z); this.hint('catch'); this.next = 0.2; } else this.light(b); }
  }
  /** Shots that miss enemies may hit bells, beacons, the wisp. Returns true when something took the shot. */
  onShot(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, dmg: number): boolean {
    const s = this.s; const near = (x: number, y: number, z: number, r: number): boolean => { const ax = x - ox, ay = y - oy, az = z - oz, t = clamp(ax * dx + ay * dy + az * dz, 0, max + r + 0.2); return (ox + dx * t - x) ** 2 + (oy + dy * t - y) ** 2 + (oz + dz * t - z) ** 2 < r * r; };
    for (const b of s.bells) if (near(b.x, b.y - 0.6, b.z, 1.35)) { this.ring(b); return true; }
    for (const b of s.beacons) if (!b.lit && near(b.x, b.y + 1.2, b.z, 1.15)) { this.feed(b, dmg); return true; }
    if (s.wisp.on && s.wisp.glow <= 0 && near(s.wisp.x, s.wisp.y, s.wisp.z, 0.9)) { this.wispFuel += dmg; s.emit('feed', s.wisp.x, s.wisp.y, s.wisp.z, this.wispFuel / 60); if (this.wispFuel > 60) { this.wispFuel = 0; this.rewisp(); } return true; } return false;
  }
  private wispFuel = 0;
  private ring(b: { x: number; y: number; z: number; cool: number; swing: number }): void {
    const s = this.s; b.swing = 1; if (b.cool > 0) { s.emit('bell', b.x, b.y, b.z, 0.35); return; } b.cool = s.def.type === 'boss' ? 17 : 14; s.tally.bells++; s.emit('bell', b.x, b.y, b.z, 1);
    for (const e of s.foes) if (e.alive && Math.hypot(e.x - b.x, e.z - b.z) < 17) { if (e.type === 'cantor') breakSong(s, e); else s.stunFoe(e, 3); }
    // Every ring wakes something that was asleep.
    const c = s.nav.nearest(b.x + s.rng.range(-5, 5), b.z + s.rng.range(-5, 5)); if (c >= 0) { const x = s.nav.cx(c), z = s.nav.cz(c), at = { x, y: s.nav.height(x, z), z }; if (Math.hypot(x - s.player.p.x, z - s.player.p.z) > 5 && s.count() < s.def.alive + 4) this.add('husk', at); }
  }
}
