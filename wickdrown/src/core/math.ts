export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach factor. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
export const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
export function wrapAngle(a: number): number { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
export const turnTo = (a: number, to: number, step: number): number => a + clamp(wrapAngle(to - a), -step, step);
export const dist2 = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);

function h2(x: number, y: number): number { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function h3(x: number, y: number, z: number): number { return h2(x + Math.imul(z | 0, 7919), y + Math.imul(z | 0, 104729)); }
const q = (t: number): number => t * t * (3 - 2 * t);
/** Value noise in 0..1. */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = q(x - ix), fy = q(y - iy);
  return lerp(lerp(h2(ix, iy), h2(ix + 1, iy), fx), lerp(h2(ix, iy + 1), h2(ix + 1, iy + 1), fx), fy);
}
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = q(x - ix), fy = q(y - iy), fz = q(z - iz);
  const l = (k: number): number => lerp(lerp(h3(ix, iy, k), h3(ix + 1, iy, k), fx), lerp(h3(ix, iy + 1, k), h3(ix + 1, iy + 1, k), fx), fy);
  return lerp(l(iz), l(iz + 1), fz);
}
export function fbm2(x: number, y: number, oct = 4): number { let s = 0, a = 0.5; for (let i = 0; i < oct; i++) { s += a * noise2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.2; a *= 0.5; } return s; }
export function fbm3(x: number, y: number, z: number, oct = 3): number { let s = 0, a = 0.5; for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 - 9.2; z = z * 2.03 + 4.4; a *= 0.5; } return s; }
