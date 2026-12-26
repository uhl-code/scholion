import { clamp, wrapAngle } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { PLAYER, WEAPONS } from '../sim/data.ts';
import { MARK } from '../sim/bosses.ts';
import { St, emptyInput } from '../sim/state.ts';
import type { Enemy, InputFrame } from '../sim/state.ts';
import type { Sim } from '../sim/sim.ts';

/** Skill of the simulated player: reaction in seconds, aim error in radians, turning speed, chance to dodge, how well it keeps its distance and how often it stands still while it fights. */
export interface Skill { react: number; err: number; turn: number; dodge: number; keep: number; still: number }
export const SKILLS: Record<'new' | 'average' | 'good', Skill> = { new: { react: 0.5, err: 0.11, turn: 3, dodge: 0.3, keep: 0.3, still: 0.55 }, average: { react: 0.32, err: 0.06, turn: 5, dodge: 0.62, keep: 0.65, still: 0.28 }, good: { react: 0.2, err: 0.022, turn: 8, dodge: 0.92, keep: 1, still: 0 } };

/** Plays the simulation through the same input frame as a person. */
export class Bot {
  readonly input: InputFrame = emptyInput(); private field: Uint16Array | null = null; private sim: Sim | null = null; private rng = new Rng(7); private skill: Skill; private goalT = 0; private strafe = 1; private strafeT = 0; private ex = 0; private ey = 0; private errT = 0; private seen = new Map<number, number>(); private judged = new Map<number, boolean>(); private stuck = 0; private lx = 0; private lz = 0; private dashCool = 0; private hopT = 0; private gx = 0; private gz = 0; private idleT = 0; private slow = 1; private blind = 0;
  constructor(skill: Skill = SKILLS.average, seed = 7) { this.skill = skill; this.rng.seed(seed); }
  think(s: Sim, dt: number): InputFrame {
    const i = this.input, p = s.player, sk = this.skill, r = this.rng, enc = s.encounter;
    if (this.sim !== s) { this.sim = s; this.field = s.nav.field(); this.goalT = 0; i.yaw = p.yaw; i.pitch = 0; this.seen.clear(); this.judged.clear(); }
    i.dash = i.jump = i.swap = i.flare = false; i.jumpHeld = true; i.mx = i.mz = 0; if (p.dead) { i.fire = false; return i; }
    this.errT -= dt; if (this.errT < 0) { this.errT = r.range(0.25, 0.6); const a = r.next() * 6.28, q = sk.err * Math.sqrt(r.next()); this.ex = Math.cos(a) * q; this.ey = Math.sin(a) * q; }
    this.strafeT -= dt; if (this.strafeT < 0) { this.strafeT = r.range(0.7, 1.9); this.strafe = r.sign(); } this.dashCool -= dt; this.idleT -= dt; if (this.idleT < 0) { this.idleT = r.range(0.7, 1.6); this.slow = r.chance(sk.still) ? 0.2 : 1; }
    const eye = p.p.y + PLAYER.eye; let best: Enemy | null = null, bs = 1e9, near = 0, close = 1e9, alone = 1e9, back: Enemy | null = null;
    for (const e of s.foes) {
      if (!e.alive || e.st === St.Hidden || e.st === St.Rise) continue; const l = Math.hypot(e.x - p.p.x, e.z - p.p.z); if (l < 4.5) near++; if (l < close) close = l;
      const w = e.parts.find((q) => q.weak) ?? e.parts[0], sn = Math.sin(e.yaw), c = Math.cos(e.yaw), tx = e.x + (w ? w.x * c + w.z * sn : 0), ty = e.y + (w?.y ?? 1), tz = e.z + (w ? -w.x * sn + w.z * c : 0);
      const vis = s.world.clear(p.p.x, eye, p.p.z, tx, ty, tz) || s.world.clear(p.p.x, eye, p.p.z, e.x, e.y + e.def.height * 0.6, e.z), side = Math.abs(wrapAngle(Math.atan2(-(e.x - p.p.x), -(e.z - p.p.z)) - i.yaw)); if (l < alone) { alone = l; back = e; }
      if (!vis || (side > 0.95 && l > 3.5 + sk.keep * 4)) { this.seen.delete(e.id); continue; } const t = (this.seen.get(e.id) ?? 0) + dt; this.seen.set(e.id, t); if (t < sk.react) continue;
      let v = l + Math.abs(wrapAngle(Math.atan2(-(e.x - p.p.x), -(e.z - p.p.z)) - i.yaw)) * 4; if (e.type === 'chorister') v -= 6; if (e.type === 'thief' && (e.mode || e.mark)) v -= 12; if (e.mark === 1 && e.mode) v -= 14; if (e.def.threat === 0) v -= enc.giant?.shield && e.type !== 'tidewright' ? -8 : 4; if (e.type === 'warden' && e.stun <= 0) v += 5; if (e.type === 'moth') v += 1; if (v < bs) { bs = v; best = e; }
    }
    // Aim
    let ax = enc.goal.x, ay = enc.goal.y + 1.2, az = enc.goal.z, shoot = false, tol = 0.09; const rear = back as Enemy | null; this.blind = !best && rear && alone < 16 ? this.blind + dt : 0; if (rear && this.blind > 0.4 + sk.react * 1.5) { ax = rear.x; ay = rear.y + 1; az = rear.z; } const lamp = this.target(s, eye);
    if (lamp && (!best || close > 7 || (enc.giant && r.chance(0.98)))) { ax = lamp.x; ay = lamp.y; az = lamp.z; shoot = true; tol = 0.06; }
    else if (best) { const e = best as Enemy, w = e.parts.find((q) => q.weak && (e.type !== 'warden' || e.stun > 0)) ?? e.parts[0], sn = Math.sin(e.yaw), c = Math.cos(e.yaw); ax = e.x + (w ? w.x * c + w.z * sn : 0); ay = e.y + (w?.y ?? 1); az = e.z + (w ? -w.x * sn + w.z * c : 0); shoot = true; tol = Math.max(0.05, 0.4 / Math.max(2, Math.hypot(ax - p.p.x, az - p.p.z))); }
    const dx = ax - p.p.x, dz = az - p.p.z, dl = Math.hypot(dx, dz) || 1, wy = (dl > 1.5 ? Math.atan2(-dx, -dz) : i.yaw) + this.ex, wp = Math.atan2(ay - eye, dl) + this.ey, dy = wrapAngle(wy - i.yaw), step = sk.turn * dt; i.yaw += clamp(dy * 0.35, -step, step); i.pitch += clamp((wp - i.pitch) * 0.35, -step, step);
    const id = p.slots[p.cur] ?? 'snapwick', range = WEAPONS[id].range; shoot = shoot && Math.abs(dy) < tol + sk.err * 0.5 && dl < range;
    if (WEAPONS[id].mode === 'charge') i.fire = shoot ? p.charge < 0.98 : p.charging && p.charge < 0.98; else i.fire = shoot;
    // Weapon choice: the heavy one up close or when there is Light to spare.
    const other = p.slots[p.cur ? 0 : 1]; if (other && p.swapT <= 0 && !p.charging) { const heavy = p.cur === 1, want = p.light > 38 && close < WEAPONS[p.slots[1] ?? 'snapwick'].range * 0.7; if (want !== heavy && r.chance(0.02)) i.swap = true; }
    // Movement: objective, embers, distance to enemies.
    this.goalT -= dt; let gx = enc.goal.x, gz = enc.goal.z, stop = 3.2; const t = s.def.type; if (t === 'flee' || t === 'blackout') stop = 0.8; if (t === 'escort') stop = 2.5; if (enc.key === 'bridge' || enc.key === 'crosslamp' || enc.key === 'cross') stop = enc.key === 'cross' ? 7 : 1; if (t === 'boss') stop = enc.key === 'lens' ? 6 : 10; if (t === 'waves' || t === 'hunt' || t === 'heist') stop = t === 'heist' ? 4 : 7;
    if (t === 'waves' && enc.markers[0]?.on && enc.markers[0].kind === 'foe') stop = 2;
    if (t === 'waves' && best) { const e = best as Enemy; gx = e.x; gz = e.z; }
    if ((p.light < 45 || p.hp < 50) && t !== 'flee') { let bd = t === 'hold' ? 4.5 : 12; for (const m of s.embers) if (m.on && !m.pull) { const l = Math.hypot(m.x - p.p.x, m.z - p.p.z); if (l < bd) { bd = l; gx = m.x; gz = m.z; stop = 0.5; } } if (bd > 11 && t !== 'hold' && (p.light < 25 || p.hp < 40)) for (const o of s.oils) { const l = Math.hypot(o.x - p.p.x, o.z - p.p.z), c = s.nav.cell(o.x, o.z); if (o.cool <= 0 && l < 26 && c >= 0 && s.flowP[c] !== 65535) { gx = o.x; gz = o.z; stop = 0.7; } } }
    if (this.goalT <= 0) { this.goalT = 0.3; this.gx = gx; this.gz = gz; s.nav.flow(this.field as Uint16Array, gx, gz); }
    let mx = 0, mz = 0; const gl = Math.hypot(this.gx - p.p.x, this.gz - p.p.z); if (gl > stop && s.nav.steer(this.field as Uint16Array, p.p.x, p.p.z)) { mx = s.nav.dirX; mz = s.nav.dirZ; } else if (gl > stop && s.nav.dist(this.field as Uint16Array, p.p.x, p.p.z) > 1e8) { mx = (gx - p.p.x) / gl; mz = (gz - p.p.z) / gl; }
    const rush = t === 'flee' && enc.step !== 1; if (best && !rush) { const e = best as Enemy, l = Math.hypot(e.x - p.p.x, e.z - p.p.z) || 1, ux = (e.x - p.p.x) / l, uz = (e.z - p.p.z) / l, keep = e.def.threat === 0 ? 8 : 5.5; if (l < keep) { mx = mx * 0.4 - ux * 1.2 * sk.keep; mz = mz * 0.4 - uz * 1.2 * sk.keep; } mx += -uz * this.strafe * 0.7; mz += ux * this.strafe * 0.7; }
    if (t === 'hold') { const l = Math.hypot(enc.goal.x - p.p.x, enc.goal.z - p.p.z); if (l > 5 && l < 9 && Math.abs(enc.goal.y - p.p.y) < 2) { mx += ((enc.goal.x - p.p.x) / l) * 1.6; mz += ((enc.goal.z - p.p.z) / l) * 1.6; } }
    if (best && (best as Enemy).type === 'warden' && (best as Enemy).stun <= 0 && close < 8) { const e = best as Enemy, bx = e.x - Math.sin(e.yaw) * 3.4 - p.p.x, bz = e.z - Math.cos(e.yaw) * 3.4 - p.p.z, l = Math.hypot(bx, bz) || 1; mx += (bx / l) * 0.8; mz += (bz / l) * 0.8; }
    let danger = false; // Danger: leave marked ground, jump rings, dash through strikes.
    for (const z of s.zones) { if (!z.on) continue; const ddx = p.p.x - z.x, ddz = p.p.z - z.z, l = Math.hypot(ddx, ddz) || 1; if (z.kind === 'mark' && l < z.r + 1 && z.t < z.dur - sk.react && this.once(z.x * 53 + z.z * 17, r, 0.45 + sk.dodge * 0.55)) { danger = true; mx = ddx / l * 3 + this.strafe * 0.1; mz = ddz / l * 3; if (z.t < 0.35 && l < z.r && z.a !== MARK.rain) this.dodge(z.x * 91 + z.z, i, r); } if (z.kind === 'ring' && Math.abs(l - z.r) < z.a * 0.16 + 0.4 && l > z.r) { if (this.once(z.x * 7 + z.z * 3 + z.dur + 1000 + Math.round((s.time + z.t) * 2), r)) i.jump = true; } if (z.kind === 'pool' && l < z.r + 0.5) { mx += ddx / l * 1.5; mz += ddz / l * 1.5; } }
    for (const e of s.foes) if (e.alive && (e.st === St.Windup || e.st === St.Strike) && e.def.threat > 0) { const l = Math.hypot(e.x - p.p.x, e.z - p.p.z), reach = e.type === 'shepherd' ? (e.st === St.Strike ? 5.5 : 0) : e.type === 'lurker' ? (e.st === St.Strike ? 3 : 0) : e.type === 'mirebringer' ? 0 : e.def.range + 0.7; if (l < reach && (e.st === St.Strike || e.t > e.dur - 0.16)) { mx = -(e.z - p.p.z) / (l || 1) * this.strafe - (e.x - p.p.x) / (l || 1) * 0.6; mz = (e.x - p.p.x) / (l || 1) * this.strafe - (e.z - p.p.z) / (l || 1) * 0.6; this.dodge(e.id * 1000 + Math.round(e.age - e.t), i, r); } }
    for (const q of s.shots) if (q.on && !q.mine) { const l = Math.hypot(q.x - p.p.x, q.z - p.p.z); if (l < 3 && Math.abs(q.y - p.p.y - 1) < 1.6 && (q.vx * (p.p.x - q.x) + q.vz * (p.p.z - q.z)) > 0) { mx += -q.vz * 0.2 * this.strafe; mz += q.vx * 0.2 * this.strafe; if (l < 2) this.dodge(q.t * 0 + Math.round(q.vx * 100), i, r); } }
    if (s.def.beam && s.beamOn > 0) { const c = s.level.center, a = Math.atan2(p.p.x - c.x, p.p.z - c.z), l = Math.hypot(p.p.x - c.x, p.p.z - c.z); for (let k = 0; k < 2; k++) { const q = wrapAngle(a - s.beamAngle - k * Math.PI); if (q > 0 && q * l < 4.5) this.dodgeBeam(i, l, q, r); } }
    if (rush && p.dashes > 0 && this.dashCool < 0) { i.dash = true; this.dashCool = 1.3; }
    if (near >= 3 && p.light > 48 && p.flareCool <= 0 && r.chance(0.05)) i.flare = true; if (s.wisp.on && s.wisp.glow <= 0 && p.light > 32 && Math.hypot(s.wisp.x - p.p.x, s.wisp.z - p.p.z) < 5) i.flare = true;
    if (best && !rush && !danger) { mx *= this.slow; mz *= this.slow; }
    // A person sees the edge: no step into the void.
    const ml0 = Math.hypot(mx, mz); if (ml0 > 0.05) { const hole = (x: number, z: number): boolean => { const h = s.nav.height(p.p.x + x, p.p.z + z); return Number.isNaN(h) || h < p.p.y - 3.5; }, k = 1.5 / ml0; if (hole(mx * k, mz * k)) { if (!hole(0, Math.sign(mz) * 1.5)) mx = 0; else if (!hole(Math.sign(mx) * 1.5, 0)) mz = 0; else { mx *= -0.6; mz *= -0.6; } i.dash = false; } }
    // Unstick
    this.stuck = Math.hypot(p.p.x - this.lx, p.p.z - this.lz) < 0.02 && Math.hypot(mx, mz) > 0.3 ? this.stuck + dt : 0; this.lx = p.p.x; this.lz = p.p.z; this.hopT -= dt; if (this.stuck > 0.35) { i.jump = true; this.stuck = 0; this.strafe = r.sign(); this.hopT = 0.4; } if (this.hopT > 0) { mx += -mz * this.strafe; mz += mx * this.strafe; }
    if (!Number.isNaN(s.nav.height(p.p.x + mx * 0.8, p.p.z + mz * 0.8)) && s.nav.height(p.p.x + mx * 0.8, p.p.z + mz * 0.8) - p.p.y > 0.45 && !p.airborne) i.jump = true;
    const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw); i.mx = mx * cs - mz * sn; i.mz = -mx * sn - mz * cs; const ml = Math.hypot(i.mx, i.mz); if (ml > 1) { i.mx /= ml; i.mz /= ml; } return i;
  }
  private target(s: Sim, eye: number): { x: number; y: number; z: number } | null { const p = s.player; if (p.light < 14) return null; for (const m of s.encounter.markers) { if (!m.on || !['beacon', 'bell', 'lens'].includes(m.kind) || (s.def.type === 'hold')) continue; if (m.kind === 'beacon' && m.v >= 1) continue; const y = m.kind === 'bell' ? m.y - 0.6 : m.y - 0.1, l = Math.hypot(m.x - p.p.x, m.z - p.p.z); if (l > 34) continue; const d = l || 1; if (s.world.clear(p.p.x, eye, p.p.z, m.x - (m.x - p.p.x) / d, y, m.z - (m.z - p.p.z) / d)) return { x: m.x, y, z: m.z }; } return null; }
  private once(key: number, r: Rng, chance = this.skill.dodge): boolean { const k = Math.round(key); if (!this.judged.has(k)) { if (this.judged.size > 200) this.judged.clear(); this.judged.set(k, r.chance(chance)); } return this.judged.get(k) ?? false; }
  private dodge(key: number, i: InputFrame, r: Rng): void { if (this.dashCool > 0) return; if (this.once(key, r)) { i.dash = true; this.dashCool = 0.35; } }
  private dodgeBeam(i: InputFrame, l: number, q: number, r: Rng): void { if (q * l < 1.9 && this.dashCool < 0 && r.chance(this.skill.dodge * 0.3)) { i.dash = true; this.dashCool = 0.6; } }
}
