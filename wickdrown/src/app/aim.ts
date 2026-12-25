import { clamp, damp, wrapAngle } from '../core/math.ts';
import { PLAYER, WEAPONS } from '../sim/data.ts';
import type { Sim } from '../sim/sim.ts';
import { St } from '../sim/state.ts';

/** Help for thumbs: finds what the player means to hit, slows the view over it, follows it a little and fires. */
export class Aim {
  /** Factor for the look speed while a target is under the crosshair. */
  slow = 1; fire = false; private hold = 0;
  step(sim: Sim, yaw: number, pitch: number, assist: number, auto: boolean, looking: boolean, dt: number, nudge: (y: number, p: number) => void): void {
    const p = sim.player, cur = p.slots[p.cur] ?? 'snapwick', w = WEAPONS[cur], ex = p.p.x, ey = p.p.y + PLAYER.eye, ez = p.p.z; let best = 1e9, by = 0, bp = 0, bd = 0, br = 0, found = false;
    for (const e of sim.foes) { if (!e.alive || e.st === St.Hidden || (e.type === 'index' && e.vis < 0.25) || (e.type === 'falselantern' && e.mode === 0)) continue; const pt = e.def.parts.length > 1 && e.def.threat > 0 ? e.def.parts[0] : e.def.parts[e.def.parts.length - 1]; if (!pt) continue; const s = Math.sin(e.yaw), c = Math.cos(e.yaw), x = e.x + pt.x * c + pt.z * s, y = e.y + pt.y, z = e.z - pt.x * s + pt.z * c, dx = x - ex, dy = y - ey, dz = z - ez, d = Math.hypot(dx, dy, dz); if (d > w.range * 1.02 || d < 0.3) continue; const ty = Math.atan2(-dx, -dz), tp = Math.asin(dy / d), a = wrapAngle(ty - yaw), q = tp - pitch, r = Math.max(0.03, pt.r / d), off = Math.hypot(a, q * 0.8) / (r + 0.09); if (off < best && off < 3 && sim.world.clear(ex, ey, ez, x, y, z)) { best = off; by = a; bp = q; bd = d; br = r; found = true; } }
    this.slow = 1; this.fire = false; if (!found) { this.hold = 0; return; } const k = assist;
    if (best < 1.6) this.slow = 1 - 0.5 * k * (1 - best / 1.6); if (best < 2.4 && k > 0) { const g = damp((looking ? 2.6 : 4.2) * k, dt) * (1 - best / 2.6); nudge(clamp(by, -0.12, 0.12) * g, clamp(bp, -0.09, 0.09) * g); }
    const cone = br * 1.15 + 0.02 + 0.03 * k + (w.mode === 'arc' ? 0.07 : 0) + w.spread * 0.4; const on = Math.hypot(by, bp) < cone && (cur !== 'scattercoal' || bd < 11); this.hold = on ? 0.12 : this.hold - dt;
    if (auto && this.hold > 0) this.fire = w.mode === 'charge' ? p.charge < 0.98 : p.light > sim.cost(cur) * 1.02 || p.light < 4;
  }
}
