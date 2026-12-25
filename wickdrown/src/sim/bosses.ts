import { clamp, damp, sat, turnTo } from '../core/math.ts';
import type { Enemy } from './state.ts';
import { St } from './state.ts';
import type { Sim } from './sim.ts';

/** Marks on the floor: `a` says what comes down when the time is up. */
export const MARK = { stab: 1, leap: 2, bell: 3, slam: 4, rain: 5 } as const;
/** Boss attack in `mode`; the view reads mode, t and dur to pose the body. */
export const B = { idle: 0, stab: 1, stuck: 2, ring: 3, spit: 4, tide: 5, volley: 6, bells: 7, verse: 8, leap: 9, storm: 10, shuffle: 11, slam: 12, hand: 13, inhale: 14, rain: 15, lens: 16, down: 17 } as const;

function begin(s: Sim, e: Enemy, mode: number, dur: number, note: string): void { e.mode = mode; e.t = 0; e.dur = dur * (mode === B.stuck || mode === B.idle || mode === B.down ? 1 : s.diff.windup); e.c = 0; if (note) s.emit('windup', e.x, e.y + e.def.height * 0.6, e.z, e.dur, 1, note); }
function idle(e: Enemy, t: number): void { e.mode = B.idle; e.t = 0; e.dur = t; }
const part = (e: Enemy, i: number, x: number, y: number, z: number): void => { const p = e.parts[i]; if (p) { p.x = x; p.y = y; p.z = z; } };
/** World point to the boss's own frame, for hands and beaks that reach somewhere. */
function toLocal(e: Enemy, x: number, z: number): [number, number] { const dx = x - e.x, dz = z - e.z, c = Math.cos(e.yaw), n = Math.sin(e.yaw); return [dx * c - dz * n, dx * n + dz * c]; }

export function tickBoss(s: Sim, e: Enemy, dt: number): void {
  if (e.st === St.Rise) { if (e.t >= e.dur) { e.st = St.Move; idle(e, 1); } return; }
  const r = e.hp / e.maxHp, ph = e.type === 'quench' && e.phase === 3 ? 3 : r > 0.67 ? 0 : r > 0.34 ? 1 : 2;
  if (ph > e.phase) { e.phase = ph; s.emit('phase', e.x, e.y + e.def.height * 0.5, e.z, ph, 0, e.type); for (let i = 0; i < 8; i++) s.ember(e.x + s.rng.range(-3, 3), e.y + 3, e.z + s.rng.range(-3, 3), 6); }
  BOSS[e.type as keyof typeof BOSS]?.(s, e, dt, Math.hypot(s.player.p.x - e.x, s.player.p.z - e.z));
}

const BOSS = {
  /** Wades on stilts, stabs with its beak and raises the tide. The lure on its head is the weak spot. */
  tidewright(s: Sim, e: Enemy, dt: number, l: number): void {
    const p = s.player, c = s.level.center, stuck = e.mode === B.stuck;
    if (e.mode === B.tide) {
      // Under water: only its light shows. It leaps up under the player.
      s.tideHold = 1; e.st = e.c === 1 ? St.Move : St.Hidden; const k = damp(1.1, dt); if (e.c === 0) { e.x += (p.p.x - e.x) * k; e.z += (p.p.z - e.z) * k; e.a -= dt; e.y = s.water - 7; if (e.a <= 0 && s.tide > 0.8) { e.c = 1; e.b = 0; e.tx = p.p.x; e.tz = p.p.z; s.zone('mark', e.tx, p.p.y, e.tz, 2.5, 1.15 * s.diff.windup, MARK.stab); s.emit('windup', e.tx, p.p.y, e.tz, 1.1, 1, 'tidewright'); e.x = e.tx; e.z = e.tz; } }
      else { e.b += dt; const w = 1.15 * s.diff.windup; e.y = e.b < w ? s.water - 7 + (e.b / w) * 2 : Math.min(s.level.center.y - 1.2, e.y + 26 * dt); part(e, 2, 0, 4.6, 1.8); if (e.b > w + 2.4) { e.c = 0; e.a = 1.1; e.aim++; } }
      if (e.aim >= 3 + e.phase) { s.tideHold = 0; e.st = St.Move; e.y = c.y; part(e, 2, 0, 6.4, 2.9); idle(e, 2); e.x = c.x + clamp(e.x - c.x, -11, 11); e.z = c.z + clamp(e.z - c.z, -11, 11); s.emit('surface', e.x, e.y, e.z); }
      return;
    }
    e.y += (c.y - e.y) * damp(3, dt); if (!stuck) e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), e.def.turn * dt * (e.mode === B.stab && e.t > e.dur * 0.6 ? 0.1 : 1));
    if (e.mode === B.idle) {
      part(e, 2, 0, 6.4 + Math.sin(e.age) * 0.2, 2.9); const v = l > 9 ? e.def.speed * (1 + e.phase * 0.25) : l < 5 ? -2 : 0.6; e.vx = Math.sin(e.yaw) * v; e.vz = Math.cos(e.yaw) * v; e.x += e.vx * dt; e.z += e.vz * dt; const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz); if (d > 15) { e.x = c.x + dx / d * 15; e.z = c.z + dz / d * 15; } e.gait += Math.abs(v) * dt; if (Math.floor(e.gait / 2.6) !== Math.floor((e.gait - Math.abs(v) * dt) / 2.6)) s.emit('stomp', e.x, e.y, e.z, 0.8, 0, 'tidewright');
      if (e.t > e.dur && !p.dead) {
        e.a++; const n = e.a % 6;
        if (e.phase >= 1 && n === 5) { begin(s, e, B.tide, 1, 'tide'); e.a = 1.6; e.aim = 0; e.b = 0; return; }
        if (n === 2 || (n === 4 && e.phase < 1)) begin(s, e, B.spit, 1, 'spit'); else if (n === 3 && l < 13) begin(s, e, B.ring, 1.1, 'sweep'); else begin(s, e, B.stab, 1.1 - e.phase * 0.1, 'tidewright');
        e.tx = p.p.x; e.tz = p.p.z;
      }
    } else if (e.mode === B.stab) {
      if (e.t < e.dur * 0.55) { e.tx = p.p.x + p.v.x * 0.12; e.tz = p.p.z + p.v.z * 0.12; const d = Math.hypot(e.tx - e.x, e.tz - e.z); if (d > 10) { e.x += Math.sin(e.yaw) * 9 * dt; e.z += Math.cos(e.yaw) * 9 * dt; } } else if (!e.c) { e.c = 1; s.zone('mark', e.tx, p.p.y, e.tz, 2.1, e.dur * 0.45, MARK.stab); }
      if (e.t >= e.dur) { begin(s, e, B.stuck, 2.1 - e.phase * 0.25, ''); const q = toLocal(e, e.tx, e.tz); part(e, 2, q[0], 1.1, q[1]); s.emit('strike', e.tx, e.y, e.tz, 1, 0, 'tidewright'); }
    } else if (stuck) { if (e.t >= e.dur) { if (e.phase >= 1 && e.b < e.phase) { e.b++; begin(s, e, B.stab, 0.85, 'tidewright'); } else { e.b = 0; idle(e, 1.1); } } }
    else if (e.mode === B.ring) { if (e.t >= e.dur && !e.c) { e.c = 1; s.zone('ring', e.x, c.y, e.z, 1.5, 1.5, 13); s.emit('strike', e.x, e.y, e.z, 2, 0, 'tidewright'); if (e.phase > 1) e.b = 0; } if (e.c === 1 && e.phase >= 1 && e.t >= e.dur + 0.65) { e.c = 2; s.zone('ring', e.x, c.y, e.z, 1.5, 1.5, 13); s.emit('strike', e.x, e.y, e.z, 2, 0, 'tidewright'); } if (e.t > e.dur + 1.2) idle(e, 1); }
    else if (e.mode === B.spit) { if (e.t >= e.dur + e.c * 0.24 && e.c < 3 + e.phase) { const T = clamp(l / 13, 0.8, 1.5), a = (e.c - 1 - e.phase * 0.5) * 2.4, tx = p.p.x + Math.cos(e.yaw) * a, tz = p.p.z - Math.sin(e.yaw) * a, hx = e.x + Math.sin(e.yaw) * 2, hz = e.z + Math.cos(e.yaw) * 2, y = e.y + 5.4; e.c++; s.shoot('gob', hx, y, hz, (tx - hx) / T, (p.p.y - y) / T + 6 * T, (tz - hz) / T, 12, 0.42, 9, false, 5); s.emit('strike', hx, y, hz, 0, 0, 'mirebringer'); } if (e.t > e.dur + 1.6) idle(e, 0.9); }
  },
  /** Armoured by its choir until a bell breaks the song. */
  cantor(s: Sim, e: Enemy, dt: number, l: number): void {
    const p = s.player, c = s.level.center; if (e.mode !== B.down) { e.shield = 1; e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), e.def.turn * dt); const an = s.time * 0.16, tx = c.x + Math.cos(an) * 5, tz = c.z + Math.sin(an) * 5; e.x += (tx - e.x) * dt * 0.6; e.z += (tz - e.z) * dt * 0.6; e.y = c.y + 1.3 + Math.sin(e.age * 0.9) * 0.3; }
    if (e.mode === B.idle) { if (e.t > e.dur && !p.dead) { e.a++; const n = e.a % 5; if (n === 4 && e.phase >= 2) { begin(s, e, B.verse, 1.3, 'verse'); } else if (n === 1 || n === 3) begin(s, e, B.ring, 1.1, 'cantor'); else if (n === 2) begin(s, e, B.volley, 0.9, 'volley'); else begin(s, e, B.bells, 0.6, 'bells'); } }
    else if (e.mode === B.ring) { if (e.t >= e.dur + e.c * 0.62 && e.c <= e.phase + (e.phase > 1 ? 0 : 0)) { e.c++; s.zone('ring', e.x, c.y, e.z, 2, 2.1, 11.5); s.emit('strike', e.x, e.y + 3, e.z, 1, 0, 'cantor'); } if (e.t > e.dur + 0.9 + e.phase * 0.62) idle(e, 1.2); }
    else if (e.mode === B.volley) { const n = 4 + e.phase * 2; if (e.t >= e.dur + e.c * 0.2 && e.c < n) { const a = e.yaw + (e.c - (n - 1) / 2) * 0.42; e.c++; s.shoot('note', e.x + Math.sin(a) * 2, e.y + 4.6, e.z + Math.cos(a) * 2, Math.sin(a) * 7.5, 1.2, Math.cos(a) * 7.5, 0, 0.32, 10, false, 5.5, 1.25); s.emit('strike', e.x, e.y + 4.6, e.z, 0, 0, 'note'); } if (e.t > e.dur + n * 0.2 + 0.7) idle(e, 1.1); }
    else if (e.mode === B.bells) { const n = 3 + e.phase; if (e.t >= e.dur + e.c * 0.62 && e.c < n) { e.c++; const k = e.c % 2 ? 0.35 : 0; s.zone('mark', p.p.x + p.v.x * k, p.p.y, p.p.z + p.v.z * k, 2.2, 1.05 * s.diff.windup, MARK.bell); s.emit('windup', p.p.x, p.p.y + 5, p.p.z, 1, 0, 'bellfall'); } if (e.t > e.dur + n * 0.62 + 1) idle(e, 1.2); }
    else if (e.mode === B.verse) { if (e.t >= e.dur && !e.c) { e.c = 1; s.encounter.verse = 11; s.emit('strike', e.x, e.y + 4, e.z, 3, 0, 'verse'); } if (e.t > e.dur + 0.8) idle(e, 0.9); }
    else if (e.mode === B.down) { e.y += (c.y - 0.7 - e.y) * damp(5, dt); e.shield = 0; if (e.t > e.dur) { idle(e, 1); s.emit('shieldup', e.x, e.y + 3, e.z, 0, 0, 'cantor'); } }
    void l;
  },
  /** A thing of arms and pages. Untouchable in the dark, solid in the light. */
  index(s: Sim, e: Enemy, dt: number, l: number): void {
    const p = s.player, fake = e.mark === 9; let lit = p.light >= 50 && l < 6 + p.light * 0.1 ? 1 : 0; for (const b of s.beacons) if (b.hold > 0 && Math.hypot(b.x - e.x, b.z - e.z) < 8.5) lit = 1; for (const z of s.zones) if (z.on && z.kind === 'glow' && Math.hypot(z.x - e.x, z.z - e.z) < z.r + 1) lit = 1; if (e.stun > 0) lit = 1;
    e.vis += (lit - e.vis) * damp(lit ? 5 : 1.4, dt); e.shield = e.vis > 0.5 || fake ? 0 : 1;
    const go = (sp: number): void => { if (s.nav.steer(s.flowP, e.x, e.z)) { const k = damp(5, dt); e.vx += (s.nav.dirX * sp - e.vx) * k; e.vz += (s.nav.dirZ * sp - e.vz) * k; } const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt; if (s.nav.canStep(nx, nz, e.y)) { e.x = nx; e.z = nz; } else { e.vx *= -0.3; e.vz *= -0.3; } e.gait += Math.hypot(e.vx, e.vz) * dt; };
    if (e.mode !== B.leap) { const h = s.nav.height(e.x, e.z); if (!Number.isNaN(h)) e.y += (h - e.y) * damp(9, dt); e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), e.def.turn * dt); }
    if (e.mode === B.idle) {
      if (l > 7) go(e.def.speed * (e.shield ? 1.1 : 0.7)); else if (l < 4.5 && s.nav.steer(s.flowP, e.x, e.z, true)) { e.vx = s.nav.dirX * 3; e.vz = s.nav.dirZ * 3; const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt; if (s.nav.canStep(nx, nz, e.y)) { e.x = nx; e.z = nz; } e.gait += 3 * dt; }
      if (s.tick % 22 === 0) s.emit('skitter', e.x, e.y + 1, e.z, sat(1 - l / 30), 0, 'index');
      if (e.t > e.dur && !p.dead) { e.a++; const n = e.a % 5; if (fake) begin(s, e, B.leap, 1.1, 'index'); else if (n === 0 && e.phase >= 1) begin(s, e, B.shuffle, 1.2, 'shuffle'); else if (n === 2 || n === 4) begin(s, e, B.storm, 0.95, 'storm'); else begin(s, e, B.leap, 1.05, 'index'); }
    } else if (e.mode === B.leap) {
      if (e.t < e.dur) { if (!e.c && e.t > e.dur * 0.35) { e.c = 1; const q = s.nav.nearest(p.p.x + p.v.x * 0.2, p.p.z + p.v.z * 0.2); e.tx = q < 0 ? e.x : s.nav.cx(q); e.tz = q < 0 ? e.z : s.nav.cz(q); e.ty = q < 0 ? e.y : s.nav.height(e.tx, e.tz); s.zone('mark', e.tx, e.ty, e.tz, 2.6, e.dur * 0.65 + 0.45, MARK.leap); e.nx = e.x; e.nz = e.z; e.ny = e.y; } }
      else { const k = sat((e.t - e.dur) / 0.45); e.x = e.nx + (e.tx - e.nx) * k; e.z = e.nz + (e.tz - e.nz) * k; e.y = e.ny + (e.ty - e.ny) * k + Math.sin(k * Math.PI) * 4.5; if (k >= 1) { s.emit('strike', e.x, e.y, e.z, 1, 0, 'index'); if (e.phase >= 1 && !fake) s.zone('ring', e.x, e.y, e.z, 1.5, 1.3, 12); e.ny = 1; e.vx = e.vz = 0; begin(s, e, B.stuck, 1.5, ''); } }
    } else if (e.mode === B.stuck) { if (e.t > e.dur) idle(e, 0.55 + s.rng.next() * 0.5); }
    else if (e.mode === B.storm) { const w = 3 + e.phase, n = 5; if (e.t >= e.dur + e.c * 0.42 && e.c < w) { e.c++; const bx = e.x + Math.sin(e.yaw) * 1.4, bz = e.z + Math.cos(e.yaw) * 1.4, by = e.y + 2.5, py = (p.p.y + 0.9 - by) / Math.max(4, l) * 13; for (let i = 0; i < n; i++) { const a = e.yaw + (i - (n - 1) / 2 + (e.c % 2 ? 0 : 0.5)) * 0.2; s.shoot('page', bx, by, bz, Math.sin(a) * 13, py, Math.cos(a) * 13, 0, 0.2, 11, false, 3); } s.emit('strike', bx, by, bz, 0, 0, 'page'); } if (e.t > e.dur + w * 0.42 + 0.6) idle(e, 1.1); }
    else if (e.mode === B.shuffle) { if (e.t >= e.dur && !e.c) { e.c = 1; s.encounter.shuffle(); if (e.phase >= 2 && s.foes.filter((f) => f.alive && f.type === 'index').length < 2) for (let i = 0; i < 2; i++) { const a = s.rng.next() * 6.28, q = s.nav.nearest(e.x + Math.cos(a) * 7, e.z + Math.sin(a) * 7); const f = q >= 0 ? s.spawn('index', s.nav.cx(q), s.nav.height(s.nav.cx(q), s.nav.cz(q)), s.nav.cz(q)) : null; if (f) { f.mark = 9; f.hp = f.maxHp = 90; f.dur = 0.8; } } } if (e.t > e.dur + 1) idle(e, 0.8); }
  },
  /** The thing that drank the sun. It leans over the edge of the world; hands and heart can be hurt. */
  quench(s: Sim, e: Enemy, dt: number, l: number): void {
    const p = s.player, c = s.level.center; e.yaw = turnTo(e.yaw, Math.atan2(p.p.x - e.x, p.p.z - e.z), e.def.turn * dt); e.shield = 1;
    if (e.phase === 3) { // It is beaten, but only the lens can burn it out.
      e.mode = B.lens; s.gravity = 0.45; s.beamOn = 0.55; e.a -= dt; if (e.a < 0 && !p.dead) { e.a = 2.3 * s.diff.windup; s.zone('mark', p.p.x, p.p.y, p.p.z, 2.6, 1.25 * s.diff.windup, MARK.rain); s.emit('windup', p.p.x, p.p.y + 5, p.p.z, 1.2, 0, 'quench'); } return;
    }
    s.beamOn = e.mode === B.inhale ? 0 : 0.42 + e.phase * 0.14;
    if (e.mode === B.idle) { s.gravity = 1; part(e, 0, 0, 10.5, 1.9); if (e.t > e.dur && !p.dead) { e.a++; const n = e.a % 6; if (n === 3 || (n === 0 && e.phase > 0)) begin(s, e, B.inhale, 1.5, 'inhale'); else if (n === 5 && e.phase > 0) begin(s, e, B.rain, 1.2, 'rain'); else if (n === 2) begin(s, e, B.ring, 1.3, 'sweep'); else begin(s, e, B.slam, 1.35 - e.phase * 0.12, 'quench'); } }
    else if (e.mode === B.slam) { if (e.t < e.dur * 0.55) { e.tx = p.p.x + p.v.x * 0.15; e.tz = p.p.z + p.v.z * 0.15; e.ty = p.p.y; } else if (!e.c) { e.c = 1; s.zone('mark', e.tx, e.ty, e.tz, 3.1, e.dur * 0.45, MARK.slam); } if (e.t >= e.dur) { s.emit('strike', e.tx, e.ty, e.tz, 1, 0, 'quench'); if (e.phase > 0) s.zone('ring', e.tx, c.y, e.tz, 2, 0.9, 11); begin(s, e, B.hand, 2.7 - e.phase * 0.3, ''); const q = toLocal(e, e.tx, e.tz); part(e, 0, q[0], e.ty - e.y + 1, q[1]); } }
    else if (e.mode === B.hand) { e.shield = 0; const hx = p.p.x - e.tx, hz = p.p.z - e.tz, hl = Math.hypot(hx, hz); if (hl < 2.9 && p.p.y < e.ty + 2.5) { const k = hl > 0.05 ? 10 / hl : 0; p.v.x = k ? hx * k : Math.sin(e.yaw) * 10; p.v.z = k ? hz * k : Math.cos(e.yaw) * 10; } // nobody stands inside the hand
      if (e.t > e.dur) { part(e, 0, 0, 10.5, 1.9); if (e.b < e.phase) { e.b++; begin(s, e, B.slam, 1.05, 'quench'); } else { e.b = 0; idle(e, 1); } } }
    else if (e.mode === B.ring) { if (e.t >= e.dur + e.c * 0.7 && e.c <= Math.min(1, e.phase)) { e.c++; s.zone('ring', c.x, c.y, c.z, 1, 1.9, 12); s.emit('strike', c.x, c.y, c.z, 2, 0, 'quench'); } if (e.t > e.dur + 1.9) idle(e, 0.9); }
    else if (e.mode === B.inhale) { if (e.t >= e.dur) { e.shield = 0; if (!e.c) { e.c = 1; s.emit('strike', e.x, e.y + 10.5, e.z, 3, 0, 'inhale'); } if (s.world.clear(e.x, e.y + 10.5, e.z, p.p.x, p.p.y + 1.2, p.p.z)) { s.drain((5 + 3 * e.phase) * dt); const k = 3.4 * dt; p.v.x += (e.x - p.p.x) / Math.max(1, l) * k * 8; p.v.z += (e.z - p.p.z) / Math.max(1, l) * k * 8; } s.encounter.emberPull = { x: e.x, y: e.y + 10.5, z: e.z }; } if (e.t > e.dur + 5) { s.encounter.emberPull = null; idle(e, 1); } }
    else if (e.mode === B.rain) { s.gravity = 0.4; if (e.t >= e.dur + e.c * 0.75 && e.c < 6 + e.phase * 2) { e.c++; const k = e.c % 3 === 0 ? 0 : 5, a = s.rng.next() * 6.28; s.zone('mark', p.p.x + Math.cos(a) * k, c.y, p.p.z + Math.sin(a) * k, 2.4, 1.3 * s.diff.windup, MARK.rain); s.emit('windup', p.p.x, p.p.y + 6, p.p.z, 1.2, 0, 'bellfall'); } if (e.t > e.dur + 7) idle(e, 0.8); }
  },
};

export function bossHit(s: Sim, e: Enemy, v: number, weak: number, src: string): number {
  if (e.mark === 9) return v; if (e.st === St.Hidden || e.st === St.Rise || e.mode === B.lens) return 0; let k = 1;
  if (e.type === 'tidewright') k = weak > 1 ? (e.mode === B.stuck ? 1.25 : 1) : 0.6;
  else if (e.type === 'cantor') k = e.shield ? 0.14 : 1.15; else if (e.type === 'index') k = e.shield ? 0.1 : e.mode === B.stuck ? 1.1 : 0.65; else if (e.type === 'quench') k = e.shield ? 0.3 : 1.25;
  if (src === 'burn') k *= 0.7; const d = v * k;
  // Bosses shed embers as they are hurt, so that nobody runs dry.
  e.prey += d; const per = 42; while (e.prey > per) { e.prey -= per; const p = s.player, a = s.rng.next() * 6.28; const far = Math.hypot(e.x - p.p.x, e.z - p.p.z) > 12; s.ember(far ? p.p.x + Math.cos(a) * 5 : e.x + Math.cos(a) * 2, p.p.y + 2.5, far ? p.p.z + Math.sin(a) * 5 : e.z + Math.sin(a) * 2, 5 * s.emberMul); }
  if (e.type === 'quench' && e.hp - d <= 1) { e.hp = 2; e.phase = 3; e.a = 2; s.emit('phase', e.x, e.y + 8, e.z, 3, 0, 'quench'); s.encounter.lensStage(); return 0; }
  return d;
}
/** A bell rang: the song breaks and the Cantor falls. */
export function breakSong(s: Sim, e: Enemy): void { if (e.mode === B.down || e.st === St.Rise) return; begin(s, e, B.down, 5.6 - e.phase * 0.5, ''); s.emit('songbreak', e.x, e.y + 3, e.z, 0, 0, 'cantor'); }
