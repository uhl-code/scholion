import { PointLight } from 'three';
import type { Group } from 'three';
import { damp } from '../core/math.ts';

export interface Cand { key: number; x: number; y: number; z: number; r: number; g: number; b: number; power: number; range: number; flash: boolean }
/** A constant number of point lights that travel to wherever light is needed most, so shaders never recompile. */
export class LightPool {
  private slots: { l: PointLight; key: number; cur: number }[] = []; private c: Cand[] = []; private n = 0;
  constructor(count: number, group: Group) { for (let i = 0; i < count; i++) { const l = new PointLight(0xffffff, 0, 10, 1.5); l.castShadow = false; group.add(l); this.slots.push({ l, key: -1, cur: 0 }); } }
  begin(): void { this.n = 0; }
  add(key: number, x: number, y: number, z: number, r: number, g: number, b: number, power: number, range: number, flash = false): void { const o = (this.c[this.n] ??= { key: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, power: 0, range: 0, flash: false }); this.n++; o.key = key; o.x = x; o.y = y; o.z = z; o.r = r; o.g = g; o.b = b; o.power = power; o.range = range; o.flash = flash; }
  end(cx: number, cy: number, cz: number, fx: number, fz: number, dt: number): void {
    const L = this.c.slice(0, this.n).filter((c) => c.power > 0.01).map((c) => { const dx = c.x - cx, dy = c.y - cy, dz = c.z - cz, d = Math.hypot(dx, dy, dz), behind = d > c.range * 0.7 && dx * fx + dz * fz < 0 ? 0.25 : 1, held = this.slots.some((s) => s.key === c.key) ? 1.35 : 1; return { c, w: ((c.power * c.range) / (4 + d)) * behind * held * (c.flash ? 4 : 1) * (d > 55 ? 0 : 1) }; }).filter((q) => q.w > 0.02).sort((a, b) => b.w - a.w).slice(0, this.slots.length);
    const free = L.filter((q) => !this.slots.some((s) => s.key === q.c.key));
    for (const s of this.slots) { let q = L.find((w) => w.c.key === s.key); if (!q && free.length) { const f = free[0]; if (f && (s.cur < 0.06 || f.c.flash)) { q = f; free.shift(); s.key = f.c.key; s.cur = f.c.flash ? f.c.power : 0; } } if (q) { const c = q.c; s.cur = c.flash ? c.power : s.cur + (c.power - s.cur) * damp(7, dt); s.l.position.set(c.x, c.y, c.z); s.l.color.setRGB(c.r, c.g, c.b); s.l.distance = c.range; } else s.cur *= 1 - damp(11, dt); s.l.intensity = s.cur; if (!q && s.cur < 0.02) { s.key = -1; s.l.intensity = 0; } }
  }
}
