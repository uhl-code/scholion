import type { Gfx, Preset } from '../render/gfx.ts';
import { LEVELS } from '../render/levels.ts';

/** Automatic: gives way in resolution first, then asks for a cheaper graphics level. Does nothing at all while `enabled` is off, that is, when the player has chosen a level. */
export class Governor {
  private acc = 0; private n = 0; private bad = 0; private good = 0; private skip = 40; private waited = 0; private huge = 0; private strain = 0; avg = 16.7;
  enabled = true; /** Off when the player has set the resolution: then only the level may change. */ free = true; /** Frame time aimed at; longer when the player caps the frame rate or the display itself is slower. */ budget = 1000 / 60;
  /** Half seconds in a row, more or less, in which everything was in time at full resolution. */ calm = 0;
  reset(): void { this.skip = 40; this.waited = this.acc = this.n = this.huge = 0; }
  /** A new level starts without a past. */
  fresh(g: Gfx): void { this.reset(); this.bad = this.good = this.strain = this.calm = 0; g.dyn = 1; }
  /** Returns true when a cheaper level is needed. */
  frame(ms: number, g: Gfx): boolean {
    if (!this.enabled) return false; if (this.skip > 0) { this.skip--; this.waited += ms; if (this.waited < 1500) return false; this.skip = 0; }
    // A single long frame is a hiccup, several in a row are a device that cannot keep up.
    if (ms > 250) { if (++this.huge < 4) return false; ms = 250; } else this.huge = 0;
    this.acc += ms; this.n++; if (this.acc < 500) return false; const a = this.acc / this.n; this.avg = a; this.acc = this.n = 0;
    const over = a / this.budget, floor = !this.free || g.dyn <= 0.52; if (over > 1.17) { this.bad++; this.good = 0; this.calm = Math.max(0, this.calm - 6); } else if (over < 1.045) { this.good++; this.bad = 0; if (g.dyn >= 1) this.calm++; } else { this.bad = 0; this.good = 0; }
    this.strain = over > 1.17 && (floor || over > 2.2) ? this.strain + (over > 1.7 ? 1 : 0.5) : Math.max(0, this.strain - 0.5);
    if (this.strain >= 5) { this.strain = 0; return true; } if (!this.free) return false;
    if (this.bad >= 2 && g.dyn > 0.52) { g.dyn = Math.max(0.5, g.dyn - (over > 1.7 ? 0.2 : 0.1)); g.resize(g.w, g.h); this.bad = 0; this.skip = 12; this.waited = 0; } else if (this.good >= 16 && g.dyn < 1) { g.dyn = Math.min(1, g.dyn + 0.1); g.resize(g.w, g.h); this.good = 0; this.skip = 12; this.waited = 0; } return false;
  }
}
export const START: Preset = 'medium';
export const BELOW: Record<Preset, Preset> = { ultra: 'high', high: 'medium', medium: 'low', low: 'lowest', lowest: 'lowest' };
/** The next level up and how fast (ms per picture, waiting for the graphics card) the present one has to be for it. Ultra is never chosen by itself. */
const ABOVE: Partial<Record<Preset, [Preset, number]>> = { lowest: ['low', 9], low: ['medium', 5.5], medium: ['high', 6.5] };
/** The level to try next, or null. `top` is a level that turned out too much before; phones stay at Medium because of heat and battery. */
export function above(now: Preset, ms: number, mobile: boolean, cores: number, top: Preset | ''): Preset | null {
  const [up, limit] = ABOVE[now] ?? [null, 0]; if (!up || ms > limit || (up === 'high' && (mobile || cores <= 2))) return null; return top && LEVELS.indexOf(up) > LEVELS.indexOf(top) ? null : up;
}
/** Times a few whole frames, waiting for the GPU each time. */
export async function measure(draw: () => void, gl: WebGLRenderingContext | WebGL2RenderingContext): Promise<number> {
  const px = new Uint8Array(4), l: number[] = []; for (let i = 0; i < 7; i++) { const t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); l.push(performance.now() - t); if (l.length > 2 && l.reduce((a, b) => a + b, 0) > 300) break; await new Promise((r) => { requestAnimationFrame(r); }); }
  const s = l.slice(1).sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 99;
}
/** The time between two pictures that the display itself allows, from a moment in which nothing is drawn. An iPhone saving its battery gives 30 a second; no graphics level changes that. */
export function pace(): Promise<number> {
  return new Promise((ok) => { const l: number[] = []; let last = 0; const end = (): void => { clearTimeout(t); l.sort((a, b) => a - b); ok(l.length > 2 ? (l[l.length >> 2] ?? 0) : 0); }, t = setTimeout(end, 900), step = (now: number): void => { if (last) l.push(now - last); last = now; if (l.length >= 9) end(); else requestAnimationFrame(step); }; requestAnimationFrame(step); });
}
/** Tells devices apart without naming them: a save can travel from a computer to a phone, the level found for one must not. */
export function rigOf(parts: readonly (string | number)[]): string { let h = 0x811c9dc5; for (const c of parts.join('|')) { h ^= c.codePointAt(0) ?? 0; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
