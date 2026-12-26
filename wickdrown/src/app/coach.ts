import { WEAPONS } from '../sim/data.ts';
import type { Sim } from '../sim/sim.ts';
import { St } from '../sim/state.ts';

/** What the coach may explain. The number of times each was said, and whether it was ever done, is kept with the save. */
export type Lesson = 'dry' | 'flare' | 'swap' | 'jump';
const MOST: Record<Lesson, number> = { dry: 3, flare: 4, swap: 4, jump: 3 };
/** Explains an ability at the moment it would help, and stops once the player has used it. */
export class Coach {
  private sim: Sim | null = null; private said = new Set<Lesson>(); private pause = 0; private near = 0;
  /** `known` belongs to the save: `did.flare` counts uses, `flare` how often it was explained. */
  did(known: Record<string, number>, k: string): void { if (k === 'flare' || k === 'swap' || k === 'jump') known[`did.${k}`] = 1; }
  /** Called once per simulation step; `free` says that no other hint is on screen. */
  step(s: Sim, known: Record<string, number>, free: boolean, dt: number): Lesson | null {
    if (s !== this.sim) { this.sim = s; this.said.clear(); this.pause = 5; } const p = s.player, e = s.encounter; if (s.tally.flares > 0) known['did.flare'] = 1; this.pause -= dt;
    if (!free || this.pause > 0 || p.dead || e.done || e.key === 'opening' || e.key === 'great') return null;
    const say = (k: Lesson): Lesson | null => { if (this.said.has(k) || known[`did.${k}`] || (known[k] ?? 0) >= MOST[k]) return null; this.said.add(k); known[k] = (known[k] ?? 0) + 1; this.pause = 7; return k; };
    let close = 0, any = false; for (const f of s.foes) if (f.alive && f.st !== St.Hidden && f.st !== St.Rise) { const l = Math.hypot(f.x - p.p.x, f.z - p.p.z); if (l < 6) close++; if (l < 8) any = true; } this.near = any ? 0 : this.near + dt;
    const cur = p.slots[p.cur] ?? 'snapwick'; if (p.weakShot && p.light < s.cost(cur) && WEAPONS[cur].mode !== 'charge') { const k = say('dry'); if (k) return k; }
    if (close >= 3 && p.light >= s.flareCost) { const k = say('flare'); if (k) return k; }
    if (p.slots[1] && e.key !== 'flee') { const k = say('swap'); if (k) return k; }
    return this.near > 1.5 ? say('jump') : null;
  }
}
