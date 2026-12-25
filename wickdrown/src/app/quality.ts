import type { Gfx, Preset } from '../render/gfx.ts';

/** Steers the inner resolution so that the frame time stays inside its budget. */
export class Governor {
  private acc = 0; private n = 0; private bad = 0; private good = 0; private skip = 40; /** Seconds spent at the lowest resolution and still too slow. */ starved = 0; avg = 16.7; enabled = true;
  reset(): void { this.skip = 40; this.acc = this.n = 0; }
  frame(ms: number, g: Gfx): void {
    if (this.skip > 0) { this.skip--; return; } if (ms > 250) return; this.acc += ms; this.n++; if (this.acc < 500) return; const a = this.acc / this.n; this.avg = a; this.acc = this.n = 0; if (!this.enabled) return;
    if (a > 19.5) { this.bad++; this.good = 0; } else if (a < 17.4) { this.good++; this.bad = 0; } else { this.bad = 0; this.good = 0; }
    if (this.bad >= 2 && g.dyn > 0.52) { g.dyn = Math.max(0.5, g.dyn - (a > 28 ? 0.2 : 0.1)); g.resize(g.w, g.h); this.bad = 0; this.skip = 12; } else if (this.bad > 0 && g.dyn <= 0.52 && a > 24) this.starved += 0.5; else if (this.good >= 16 && g.dyn < 1) { g.dyn = Math.min(1, g.dyn + 0.1); g.resize(g.w, g.h); this.good = 0; this.skip = 12; }
  }
}
export const BELOW: Record<Preset, Preset> = { high: 'medium', medium: 'low', low: 'low' };
/** Times a few whole frames, waiting for the GPU each time, and picks the preset that fits. */
export async function measure(draw: () => void, gl: WebGLRenderingContext | WebGL2RenderingContext, mobile: boolean): Promise<Preset> {
  const px = new Uint8Array(4), l: number[] = []; for (let i = 0; i < 7; i++) { const t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); l.push(performance.now() - t); if (l.length > 2 && t > 0 && l.reduce((a, b) => a + b, 0) > 900) break; await new Promise((r) => { requestAnimationFrame(r); }); }
  const s = l.slice(1).sort((a, b) => a - b), ms = s[Math.floor(s.length / 2)] ?? 30, cores = navigator.hardwareConcurrency || 4; if (ms > 21 || cores <= 2) return 'low'; if (mobile) return ms < 7 ? 'medium' : 'low'; return ms < 6.5 ? 'high' : 'medium';
}
