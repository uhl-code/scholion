import { clamp, damp, sat, turnTo, wrapAngle } from '../core/math.ts';
import { PLAYER } from './data.ts';
import type { EnemyType } from './data.ts';
import type { Enemy } from './state.ts';
import { St } from './state.ts';
import type { Sim } from './sim.ts';
import { tickBoss, bossHit } from './bosses.ts';

/** Is the point inside what the player sees (cone and line of sight)? */
export function inView(s: Sim, x: number, y: number, z: number, half = 0.92, los = true): boolean {
  const p = s.player, dx = x - p.p.x, dy = y - (p.p.y + PLAYER.eye), dz = z - p.p.z, l = Math.hypot(dx, dy, dz); if (l < 0.5) return true;
  const c = Math.cos(p.pitch), dot = (-Math.sin(p.yaw) * c * dx + Math.sin(p.pitch) * dy - Math.cos(p.yaw) * c * dz) / l; if (dot < Math.cos(half)) return false;
  return !los || s.world.clear(p.p.x, p.p.y + PLAYER.eye, p.p.z, x, y, z);
}
const distP = (s: Sim, e: Enemy): number => Math.hypot(s.player.p.x - e.x, s.player.p.z - e.z);
export const face = (e: Enemy, x: number, z: number, rate: number, dt: number): void => { e.yaw = turnTo(e.yaw, Math.atan2(x - e.x, z - e.z), rate * dt); };
/** Starts a telegraphed attack; attacks from outside the view take longer and are announced louder. */
export function windup(s: Sim, e: Enemy, scale = 1, note: string = e.type): void {
  const seen = inView(s, e.x, e.y + e.def.height * 0.6, e.z, 0.95); e.st = St.Windup; e.t = 0; e.dur = e.def.windup * s.diff.windup * scale * (seen ? 1 : 1.35);
  s.emit('windup', e.x, e.y + e.def.height * 0.6, e.z, e.dur, seen ? 0 : 1, note);
}
function rest(s: Sim, e: Enemy, t: number): void { e.st = St.Recover; e.t = 0; e.dur = t; s.releaseToken(e); }
/** Follows the floor, with a hop up ledges and a fall over edges. */
function stand(s: Sim, e: Enemy, dt: number): void {
  const h = s.nav.height(e.x, e.z); let f = h; if (!Number.isNaN(h) && Math.abs(h - e.y) < 0.9) { const r = s.world.floor(e.x, e.y + 0.9, e.z, 1.9); if (r !== null) f = r; }
  if (Number.isNaN(f)) return; if (e.y > f + 0.02) { e.vy -= 24 * dt; e.y = Math.max(f, e.y + e.vy * dt); if (e.y === f) e.vy = 0; } else { e.vy = 0; const up = f - e.y; e.hop = Math.max(e.hop - dt * 3, up > 0.4 ? 1 : 0); e.y += up * damp(14, dt); }
}
/** Walks along the field (or straight at a visible target). Returns the distance covered. */
export function walk(s: Sim, e: Enemy, speed: number, dt: number, away = false, field = s.flowP): void {
  if (e.slow > 0) speed *= 0.5; if (e.buff > 0) speed *= 1.35;
  if (!s.nav.steer(field, e.x, e.z, away)) { e.vx *= 0.9; e.vz *= 0.9; return; }
  const k = damp(6, dt); e.vx += (s.nav.dirX * speed - e.vx) * k; e.vz += (s.nav.dirZ * speed - e.vz) * k; if (!s.nudge(e, e.vx * dt, e.vz * dt)) { e.vx *= 0.96; e.vz *= 0.96; } e.gait += Math.hypot(e.vx, e.vz) * dt;
}
const knock = (s: Sim, e: Enemy, dt: number): void => { if (Math.abs(e.kx) + Math.abs(e.kz) > 0.05) { s.nudge(e, e.kx * dt, e.kz * dt); const k = damp(6, dt); e.kx -= e.kx * k; e.kz -= e.kz * k; } };

export function tickEnemy(s: Sim, e: Enemy, dt: number): void {
  const p = s.player, l = distP(s, e); e.t += dt;
  if (e.def.heavy >= 99 && e.type !== 'chorister') { tickBoss(s, e, dt); return; }
  if (e.st === St.Rise) { if (e.t >= e.dur) { e.st = St.Move; e.t = 0; } else { if (!e.def.fly) face(e, p.p.x, p.p.z, 3, dt); return; } }
  if (e.type !== 'lurker' && !e.def.fly) { stand(s, e, dt); knock(s, e, dt); }
  if (e.stun > 0) { e.vx *= 0.8; e.vz *= 0.8; if (e.def.fly) e.y += (s.groundAt(e.x, e.y, e.z) + 0.6 - e.y) * damp(3, dt); return; }
  // High Light carries far: that is what makes a full lantern dangerous.
  if (!e.seen) { if (l < 11 + p.light * 0.42 || e.age > 9) { e.seen = true; s.emit('notice', e.x, e.y + e.def.height, e.z, 0, 0, e.type); } }
  AI[e.type]?.(s, e, dt, l);
}

type Ai = (s: Sim, e: Enemy, dt: number, l: number) => void;
/** Shared melee pattern. Returns true while an attack is running. */
function melee(s: Sim, e: Enemy, dt: number, l: number, lunge: number, turn: number, pause: number): boolean {
  const p = s.player;
  if (e.st === St.Windup) { face(e, p.p.x, p.p.z, turn * 0.6, dt); if (e.t >= e.dur) { e.st = St.Strike; e.t = 0; e.dur = 0.22; e.c = 0; s.emit('strike', e.x, e.y + 1, e.z, 0, 0, e.type); } return true; }
  if (e.st === St.Strike) {
    s.nudge(e, Math.sin(e.yaw) * lunge / e.dur * dt, Math.cos(e.yaw) * lunge / e.dur * dt);
    if (!e.c && l < e.def.range + 0.25 && Math.abs(p.p.y - e.y) < 1.7 && Math.abs(wrapAngle(Math.atan2(p.p.x - e.x, p.p.z - e.z) - e.yaw)) < 1) { e.c = 1; if (s.damagePlayer(e.def.dmg, e.x, e.z, e.type) && e.def.heavy >= 3) { p.v.x += Math.sin(e.yaw) * 11; p.v.z += Math.cos(e.yaw) * 11; p.v.y = Math.max(p.v.y, 3); } }
    if (e.t >= e.dur) rest(s, e, pause); return true;
  }
  if (e.st === St.Recover) { if (e.t >= e.dur) { e.st = St.Move; e.t = 0; } return true; }
  if (l < e.def.range && Math.abs(p.p.y - e.y) < 1.6 && !p.dead && s.takeToken(e)) { windup(s, e); return true; }
  return false;
}
/** The escorted light draws part of the crowd. */
function hunts(s: Sim, e: Enemy): boolean { return s.wisp.on && e.prey === 1 && s.wisp.glow > 0; }

const AI: Partial<Record<EnemyType, Ai>> = {
  husk(s, e, dt, l) {
    if (hunts(s, e)) { const w = s.wisp, d = Math.hypot(w.x - e.x, w.z - e.z); if (d < 1.8) { face(e, w.x, w.z, 6, dt); e.a += dt; if (e.a > 1.1) { e.a = 0; w.glow = Math.max(0, w.glow - 9); s.emit('wisphit', w.x, w.y, w.z); } } else { walk(s, e, e.def.speed * 1.25, dt, false, s.flowG); face(e, e.x + e.vx, e.z + e.vz, e.def.turn, dt); } if (l < 3) e.prey = 0; return; }
    if (e.mark === 1) { saint(s, e, dt, l); return; }
    if (melee(s, e, dt, l, 1.5, e.def.turn, 0.75)) return;
    // Shuffles, then hurries for a moment: the crowd stays uneven and readable.
    e.b -= dt; if (e.b < -1.6) e.b = s.rng.range(0.7, 1.8); const hurry = e.b > 0 && l < 17 ? 1.75 : 1; const crowd = l < 3.2 && !e.token && s.tokens >= s.diff.tokens;
    walk(s, e, e.def.speed * hurry * (e.seen ? 1 : 0.55) * (s.bright ? 1.12 : 1) * (crowd ? 0.35 : 1), dt); const near = l < 6; face(e, near ? s.player.p.x : e.x + e.vx, near ? s.player.p.z : e.z + e.vz, e.def.turn, dt);
  },
  stiller(s, e, dt, l) {
    const seen = inView(s, e.x, e.y + 1.4, e.z, 0.78) || inView(s, e.x, e.y + 0.5, e.z, 0.78); e.shield = seen ? 1 : 0; const p = s.player;
    if (seen) { if (e.st === St.Windup || e.st === St.Strike) { e.st = St.Move; s.releaseToken(e); } e.vx = e.vz = 0; e.a = 0.22; e.mode = 1; return; }
    if (e.a > 0) { e.a -= dt; return; } if (e.mode) { e.mode = 0; s.emit('scrape', e.x, e.y + 1, e.z, 1, 0, 'stiller'); }
    if (melee(s, e, dt, l, 1.2, 12, 1.1)) return;
    walk(s, e, e.def.speed * (l < 6 ? 0.72 : 1) * (s.dark ? 0.75 : 1), dt); face(e, p.p.x, p.p.z, e.def.turn, dt); e.b += Math.hypot(e.vx, e.vz) * dt; if (e.b > 2.1) { e.b = 0; s.emit('scrape', e.x, e.y, e.z, sat(1 - l / 26), 0, 'stiller'); }
  },
  moth(s, e, dt, l) {
    // Circles the brightest thing around and dives at it.
    const p = s.player; let tx = p.p.x, ty = p.p.y + 1.2, tz = p.p.z, best = p.light * 0.9 - l * 0.6, me = true;
    for (const z of s.zones) if (z.on && (z.kind === 'glow' || z.kind === 'decoy')) { const v = (z.kind === 'decoy' ? 130 : 90) - Math.hypot(z.x - e.x, z.z - e.z) * 0.6; if (v > best) { best = v; tx = z.x; ty = z.y + 1; tz = z.z; me = false; } }
    if (s.wisp.on && s.wisp.glow > 0) { const v = 55 - Math.hypot(s.wisp.x - e.x, s.wisp.z - e.z) * 0.6; if (v > best) { best = v; tx = s.wisp.x; ty = s.wisp.y; tz = s.wisp.z; me = false; } }
    for (const b of s.beacons) if (b.lit) { const v = 48 - Math.hypot(b.x - e.x, b.z - e.z) * 0.6; if (v > best) { best = v; tx = b.x; ty = b.y + 1.5; tz = b.z; me = false; } }
    const dl = Math.hypot(tx - e.x, tz - e.z);
    if (e.st === St.Windup) { e.y += dt * 1.1; e.vx *= 0.9; e.vz *= 0.9; face(e, tx, tz, 9, dt); if (e.t >= e.dur) { e.st = St.Strike; e.t = 0; const d = Math.hypot(tx - e.x, ty - e.y, tz - e.z) || 1; e.tx = (tx - e.x) / d; e.ty = (ty - e.y) / d; e.tz = (tz - e.z) / d; e.c = 0; e.dur = Math.min(0.9, (d + 2.5) / 12); s.emit('strike', e.x, e.y, e.z, 0, 0, 'moth'); } return; }
    if (e.st === St.Strike) { e.x += e.tx * 12 * dt; e.y += e.ty * 12 * dt; e.z += e.tz * 12 * dt; e.gait += dt * 6; if (!e.c && l < 0.85 && Math.abs(e.y - p.p.y - 1) < 1.2) { e.c = 1; if (s.damagePlayer(e.def.dmg, e.x, e.z, 'moth')) s.drain(4); } if (!me && s.wisp.on && !e.c && Math.hypot(s.wisp.x - e.x, s.wisp.z - e.z) < 1) { e.c = 1; s.wisp.glow = Math.max(0, s.wisp.glow - 5); s.emit('wisphit', s.wisp.x, s.wisp.y, s.wisp.z); } const g = s.groundAt(e.x, e.y, e.z); if (e.y < g + 0.35) { e.y = g + 0.35; e.ty = Math.abs(e.ty); } if (e.t >= e.dur) rest(s, e, 0.4); return; }
    if (e.st === St.Recover && e.t >= e.dur) { e.st = St.Move; e.t = 0; e.b = s.rng.range(1.4, 3.4); }
    const an = s.time * (0.9 + (e.id % 5) * 0.12) * (e.id % 2 ? 1 : -1) + e.id * 1.7, r = 4.2 + (e.id % 4) * 0.7, gx = tx + Math.cos(an) * r, gz = tz + Math.sin(an) * r, gy = ty + 1.7 + Math.sin(s.time * 2.1 + e.id) * 0.6, d = Math.hypot(gx - e.x, gy - e.y, gz - e.z) || 1, sp = Math.min(e.def.speed, d * 2.6), k = damp(3.2, dt);
    e.vx += ((gx - e.x) / d * sp - e.vx) * k; e.vy += ((gy - e.y) / d * sp - e.vy) * k; e.vz += ((gz - e.z) / d * sp - e.vz) * k; e.x += (e.vx + e.kx) * dt; e.y += e.vy * dt; e.z += (e.vz + e.kz) * dt; e.kx *= 0.92; e.kz *= 0.92; const g = s.groundAt(e.x, e.y, e.z); if (e.y < g + 0.6) e.y = g + 0.6; e.gait += dt * 3; face(e, e.x + e.vx, e.z + e.vz, 7, dt);
    e.b -= dt; if (e.b < 0 && dl < e.def.range && (me ? !s.dark && !p.dead && s.takeToken(e) : true)) windup(s, e);
    if (me && s.dark && e.b < 0) e.b = 0.5;
  },
  chorister(s, e, dt, l) {
    e.gait += dt; face(e, s.player.p.x, s.player.p.z, 0.8, dt); e.a -= dt;
    if (e.st === St.Windup) { if (e.t >= e.dur) { e.st = St.Move; e.t = 0; e.b = 4; s.emit('strike', e.x, e.y + 1.5, e.z, 0, 0, 'chorister'); if (l < 4.6 && s.damagePlayer(e.def.dmg, e.x, e.z, 'chorister')) { const p = s.player, k = 13 / Math.max(1, l); p.v.x += (p.p.x - e.x) * k; p.v.z += (p.p.z - e.z) * k; p.v.y = 4; } } return; }
    e.b -= dt; if (l < e.def.range && e.b < 0) { windup(s, e); return; }
    if (e.a <= 0) { e.a = 0.5; for (const o of s.foes) if (o.alive && o !== e && o.type !== 'chorister' && o.def.heavy < 99 && Math.hypot(o.x - e.x, o.z - e.z) < 16) { if (o.buff <= 0) s.emit('buff', o.x, o.y + o.def.height, o.z, 0, 0, '', e.x, e.y + 2, e.z); o.buff = 0.8; } }
  },
  lurker(s, e, dt, l) {
    const p = s.player, per = s.level.perches;
    if (e.st === St.Strike) { // in the air
      e.vy -= 18 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.ny = Math.min(1, e.ny + dt * 3); e.nx *= 0.9; e.nz *= 0.9;
      if (!e.c && l < 1.35 && Math.abs(e.y - p.p.y - 0.5) < 1.6) { e.c = 1; s.damagePlayer(e.def.dmg, e.x, e.z, 'lurker'); }
      const g = s.groundAt(e.x, e.y, e.z); if (e.vy < 0 && e.y <= g + 0.05) { e.y = g; e.nx = e.nz = 0; e.ny = 1; e.vy = 0; if (!s.nav.ok(e.x, e.z)) { const c = s.nav.nearest(e.x, e.z); if (c >= 0) { e.x = s.nav.cx(c); e.z = s.nav.cz(c); e.y = s.nav.height(e.x, e.z); } } rest(s, e, 1.5); s.emit('landfoe', e.x, e.y, e.z, 0, 0, 'lurker'); } return;
    }
    if (e.st === St.Recover) { if (e.t >= e.dur) { e.st = St.Special; e.t = 0; e.b = pickPerch(s, e, true); } return; }
    if (e.st === St.Windup) { if (e.t >= e.dur) { e.st = St.Strike; e.t = 0; e.c = 0; const T = clamp(l / 13, 0.45, 0.95), tx = p.p.x + p.v.x * T * 0.35, tz = p.p.z + p.v.z * T * 0.35; e.vx = (tx - e.x) / T; e.vz = (tz - e.z) / T; e.vy = (p.p.y + 0.4 - e.y) / T + 9 * T; e.yaw = Math.atan2(e.vx, e.vz); s.emit('strike', e.x, e.y, e.z, 0, 0, 'lurker'); } else e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), 6 * dt); return; }
    const t = per[e.b | 0]; if (!t || e.b < 0 || !per.length) { e.b = pickPerch(s, e, false); if (e.b < 0) { walk(s, e, e.def.speed * 0.6, dt); if (l < 5 && s.takeToken(e)) windup(s, e); } return; }
    // Crawls straight through the dark between two perches, hugging the surface it is on.
    const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z, d = Math.hypot(dx, dy, dz);
    if (d > 0.25) { const v = e.def.speed * (e.slow > 0 ? 0.5 : 1) * dt, k = Math.min(1, v / d); e.x += dx * k; e.y += dy * k; e.z += dz * k; e.gait += v; const q = damp(4, dt), near = sat(1 - d / 3); e.nx += ((near ? t.nx : t.nx * 0.6) - e.nx) * q; e.ny += (t.ny - e.ny) * q; e.nz += (t.nz - e.nz) * q; e.yaw = turnTo(e.yaw, Math.atan2(dx, dz), 9 * dt); e.st = St.Special; e.a = s.rng.range(0.8, 2.2); if (s.tick % 14 === 0) s.emit('skitter', e.x, e.y, e.z, sat(1 - l / 24), 0, 'lurker'); }
    else { e.st = St.Move; e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), 5 * dt); e.a -= dt; if (e.a < 0) { if (l < e.def.range && !p.dead && s.world.clear(e.x + t.nx * 0.5, e.y + t.ny * 0.5, e.z + t.nz * 0.5, p.p.x, p.p.y + 1, p.p.z) && s.takeToken(e)) windup(s, e); else { e.b = pickPerch(s, e, false); e.a = 1; } } }
  },
  warden(s, e, dt, l) {
    e.shield = 1; e.a = Math.max(0, e.a - 7 * dt); if (melee(s, e, dt, l, 2.1, e.def.turn, 1.25)) return; walk(s, e, e.def.speed * (s.bright ? 1.25 : 1), dt); face(e, s.player.p.x, s.player.p.z, e.def.turn, dt);
    if (l < 3 && s.tick % 40 === 0) s.emit('shieldstep', e.x, e.y, e.z, 0, 0, 'warden');
  },
  mirebringer(s, e, dt, l) {
    const p = s.player;
    if (e.st === St.Windup) { face(e, p.p.x, p.p.z, 5, dt); if (e.t >= e.dur) { const T = clamp(l / 13, 0.7, 1.5), g = 12, tx = p.p.x + p.v.x * T * 0.45, tz = p.p.z + p.v.z * T * 0.45, y = e.y + 1.8; s.shoot('gob', e.x + Math.sin(e.yaw) * 0.7, y, e.z + Math.cos(e.yaw) * 0.7, (tx - e.x) / T, (p.p.y + 0.4 - y) / T + g * T * 0.5, (tz - e.z) / T, g, 0.34, e.def.dmg, false, 5); s.emit('strike', e.x, y, e.z, 0, 0, 'mirebringer'); rest(s, e, 1); e.b = s.rng.range(1.5, 2.8); } return; }
    if (e.st === St.Recover) { if (e.t >= e.dur) { e.st = St.Move; e.t = 0; } return; }
    e.b -= dt; const see = l < e.def.range && s.world.clear(e.x, e.y + 1.7, e.z, p.p.x, p.p.y + 1.2, p.p.z);
    if (see && e.b < 0 && !p.dead && s.takeToken(e)) { windup(s, e); return; }
    if (l < 8.5) walk(s, e, e.def.speed * 1.15, dt, true); else if (!see || l > 15) walk(s, e, e.def.speed, dt); else { e.vx *= 0.9; e.vz *= 0.9; } face(e, p.p.x, p.p.z, e.def.turn, dt);
  },
  thief(s, e, dt, l) {
    const p = s.player, carrier = e.mark === 2;
    if (e.mode === 0 && !carrier) { // sneaks in
      if (e.st === St.Windup) { face(e, p.p.x, p.p.z, 12, dt); if (e.t >= e.dur) { if (l < 2.3 && Math.abs(p.p.y - e.y) < 1.7 && p.inv <= 0 && !p.dead) { const took = Math.min(p.light, 28); s.drain(took); e.loot = Math.max(16, took * 2); e.mode = 1; e.a = 15; s.emit('stolen', e.x, e.y + 1, e.z, took, 0, 'thief'); } e.st = St.Move; e.t = 0; e.b = 1.2; s.releaseToken(e); } return; }
      e.b -= dt; if (l < e.def.range && e.b < 0 && s.takeToken(e)) { windup(s, e); return; } walk(s, e, e.def.speed * (l < 5 ? 0.62 : 0.85), dt); face(e, e.x + e.vx, e.z + e.vz, 12, dt); return;
    }
    // Runs, and stumbles every few seconds: that is the moment to catch it.
    e.c += dt; const cyc = carrier ? 5.2 : 4.4, tired = e.c > cyc - 1.3; if (e.c > cyc) e.c = 0; if (tired) { if (e.st !== St.Recover) { e.st = St.Recover; s.emit('stumble', e.x, e.y + 1, e.z, 0, 0, 'thief'); } e.vx *= 0.9; e.vz *= 0.9; face(e, p.p.x, p.p.z, 5, dt); return; } e.st = St.Move;
    if (carrier && l > 19) { walk(s, e, 2, dt, true); face(e, p.p.x, p.p.z, 4, dt); return; }
    walk(s, e, e.def.speed * (carrier ? 1.02 : 1.05), dt, true); if (Math.hypot(e.vx, e.vz) < 1.2 && l < 7) walk(s, e, e.def.speed * 1.2, dt); face(e, e.x + e.vx, e.z + e.vz, 12, dt);
    if (!carrier) { e.a -= dt; if (e.a < 0 && l > 6) { e.alive = false; s.releaseToken(e); s.emit('vanish', e.x, e.y, e.z, 0, 0, 'thief'); } }
  },
  falselantern(s, e, dt, l) {
    if (e.mode === 0) { e.gait += dt; if (l < 2.6 && e.st !== St.Windup && !s.player.dead) windup(s, e, 1.1); if (e.st === St.Windup && e.t >= e.dur) { e.mode = 1; e.st = St.Strike; e.t = 0; e.c = 0; e.dur = 0.22; e.yaw = Math.atan2(s.player.p.x - e.x, s.player.p.z - e.z); s.emit('strike', e.x, e.y + 0.6, e.z, 0, 0, 'falselantern'); } return; }
    if (melee(s, e, dt, l, 1.7, e.def.turn, 0.7)) return; e.b += dt; const hop = (e.b % 0.7) < 0.42; walk(s, e, hop ? e.def.speed * 1.5 : 0.4, dt); e.hop = hop ? Math.sin(((e.b % 0.7) / 0.42) * Math.PI) : 0; face(e, s.player.p.x, s.player.p.z, e.def.turn, dt);
  },
  shepherd(s, e, dt, l) {
    const p = s.player;
    if (e.st === St.Windup) { face(e, p.p.x, p.p.z, e.t < e.dur * 0.7 ? 2.6 : 0.3, dt); if (e.t >= e.dur) { e.st = St.Strike; e.t = 0; e.c = 0; e.dur = 2.1; s.emit('strike', e.x, e.y + 1.5, e.z, 0, 0, 'shepherd'); } return; }
    if (e.st === St.Strike) {
      const sp = 15.5, ux = Math.sin(e.yaw), uz = Math.cos(e.yaw), ox = e.x, oz = e.z; e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), 0.28 * dt); s.nudge(e, ux * sp * dt, uz * sp * dt); e.gait += sp * dt; const went = Math.hypot(e.x - ox, e.z - oz);
      if (!e.c && l < 1.9 && Math.abs(p.p.y - e.y) < 2.4) { e.c = 1; if (s.damagePlayer(e.def.dmg, e.x, e.z, 'shepherd')) { p.v.set(ux * 15, 6, uz * 15); } }
      for (const o of s.foes) if (o.alive && o !== e && o.def.heavy < 9 && !o.def.fly && Math.hypot(o.x - e.x, o.z - e.z) < 1.5 + o.def.radius) { s.tally.baited++; s.hurtFoe(o, 80, 1, ux, uz, 'trample'); o.kx = ux * 12; o.kz = uz * 12; }
      if (went < sp * dt * 0.55) { e.stun = 3.2; e.mode = 1; s.tally.baited++; s.releaseToken(e); e.st = St.Recover; e.t = 0; e.dur = 0.4; e.b = 3; s.emit('crash', e.x + ux, e.y + 1.5, e.z + uz, 0, 0, 'shepherd'); s.hurtFoe(e, 40, 1, 0, 0, 'crash'); return; }
      if (e.t >= e.dur || (l > 9 && (p.p.x - e.x) * ux + (p.p.z - e.z) * uz < -3)) { e.b = 2.2; rest(s, e, 0.9); } return;
    }
    if (e.st === St.Recover) { if (e.t >= e.dur) { e.st = St.Move; e.t = 0; e.mode = 0; } return; }
    e.b -= dt; if (e.b < 0 && l > 4 && l < e.def.range + 6 && s.world.clear(e.x, e.y + 1.6, e.z, p.p.x, p.p.y + 1.2, p.p.z) && !p.dead && s.takeToken(e)) { windup(s, e); return; }
    if (l < 3 && e.b < 1.4 && s.takeToken(e)) { windup(s, e, 0.9); return; }
    walk(s, e, e.def.speed * (s.bright ? 1.3 : 1), dt); face(e, p.p.x, p.p.z, e.def.turn, dt); if (s.tick % 46 === 0) s.emit('stomp', e.x, e.y, e.z, sat(1 - l / 30), 0, 'shepherd');
  },
};

function pickPerch(s: Sim, e: Enemy, close: boolean): number {
  const per = s.level.perches, p = s.player; let best = -1, bs = 1e9;
  for (let n = 0; n < 6 && per.length; n++) { const i = s.rng.int(per.length), q = per[i]; if (!q) continue; const de = Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z), dp = Math.hypot(q.x - p.p.x, q.z - p.p.z), v = close ? de : Math.abs(dp - 8) + de * 0.35 + s.rng.next() * 3; if (v < bs && de > 0.6) { bs = v; best = i; } }
  return best;
}
/** The hollow saint hides in the crowd; bright light betrays it, the first hit unmasks it. */
function saint(s: Sim, e: Enemy, dt: number, l: number): void {
  const p = s.player;
  if (e.mode === 0) {
    const lit = p.light >= 55 && l < 6 + p.light * 0.16 && inView(s, e.x, e.y + 1.2, e.z, 0.8); e.aim += ((lit ? 1 : 0) - e.aim) * damp(lit ? 2.4 : 1.2, dt);
    if (e.lastHit < 0.1) { e.mode = 1; e.t = 0; e.st = St.Move; e.hp = e.maxHp; s.emit('unmask', e.x, e.y + 1.4, e.z, 0, 0, 'husk'); return; }
    if (l < 9) walk(s, e, 2.3, dt, true); else if (l > 15) walk(s, e, 1.9, dt); else { e.b += dt; e.vx *= 0.95; e.vz *= 0.95; if (e.b % 3 < 1.2) s.nudge(e, Math.cos(e.id + s.time * 0.4) * 1.4 * dt, Math.sin(e.id + s.time * 0.4) * 1.4 * dt); } face(e, p.p.x, p.p.z, 3, dt); return;
  }
  e.aim = 1; if (melee(s, e, dt, l, 4.2, 9, 0.55)) { if (e.st === St.Windup) e.dur = Math.min(e.dur, 0.62); return; }
  e.c += dt; if (e.c > 6 && e.hp < e.maxHp * 0.6) { e.c = 0; s.emit('blink', e.x, e.y + 1, e.z); const a = s.rng.next() * 6.283, c = s.nav.nearest(p.p.x + Math.cos(a) * 8, p.p.z + Math.sin(a) * 8); if (c >= 0 && s.flowP[c] !== 65535) { e.x = e.px = s.nav.cx(c); e.z = e.pz = s.nav.cz(c); e.y = e.py = s.nav.height(e.x, e.z); } s.emit('blink', e.x, e.y + 1, e.z); return; }
  walk(s, e, 5.6, dt); face(e, p.p.x, p.p.z, 10, dt);
}

/** Steady fire on the shield of a Warden breaks its guard after this much damage. */
const GUARD = 85;
/** Armour, shields and reactions; returns the damage that goes through. */
export function onEnemyHit(s: Sim, e: Enemy, v: number, weak: number, dx: number, dz: number, src: string): number {
  if (e.def.heavy >= 99 && e.type !== 'chorister') return bossHit(s, e, v, weak, src);
  if (e.type === 'stiller' && e.shield > 0.5 && weak <= 1 && (src === 'shot')) return v * 0.45;
  if (e.type === 'warden' && e.stun <= 0 && src === 'shot') { const front = -(dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)); if (front > 0.3) { e.a += v; if (e.a >= GUARD) { e.a = 0; s.stunFoe(e, 2.4); s.emit('crash', e.x + Math.sin(e.yaw) * 0.6, e.y + 1.3, e.z + Math.cos(e.yaw) * 0.6, 0, 0, 'warden'); } return 0; } }
  if (e.type === 'falselantern' && e.mode === 0) { e.mode = 1; e.st = St.Move; e.t = 0; s.emit('unmask', e.x, e.y + 0.8, e.z, 0, 0, 'falselantern'); return v * 2; }
  if (e.type === 'shepherd') return e.stun > 0 || weak > 1 ? v : v * 0.5;
  if (e.type === 'husk' && e.mark === 1) return e.mode === 0 ? 0.01 : v;
  return v;
}
