import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { clamp, wrapAngle } from '../core/math.ts';
import { PLAYER, WEAPONS } from '../sim/data.ts';
import type { Sim } from '../sim/sim.ts';
import type { SimEvent } from '../sim/state.ts';
import { getLang, num, onLang, t, tk } from '../app/i18n.ts';
import type { Key } from '../app/i18n.ts';
import { icon } from './icons.ts';

export function el(html: string): HTMLElement { const d = document.createElement('template'); d.innerHTML = html.trim(); return d.content.firstElementChild as HTMLElement; }
const v = new Vector3();
const ARC = '<svg viewBox="-100 -100 200 200" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M-26 -93A97 97 0 0 1 26 -93" stroke-width="7"/><path d="M-7 -78L0 -88L7 -78z" fill="currentColor" stroke-width="2"/></svg>';
/** Hints that explain a part of the display. */
const LOOK: Record<string, string> = { fire: 'lt', embers: 'lt', dark: 'lt', bright: 'lt', dry: 'lt', dash: 'dsh', flare: 'flr', swap: 'alt' };
/** Head-up display. Writes to the page only when a value has changed. */
export class Hud {
  readonly root: HTMLElement; private q: Record<string, HTMLElement> = {}; private last: Record<string, string | number> = {}; private mks: HTMLElement[] = []; private warns: { e: HTMLElement; t: number; a: number; x: number; z: number; id: number; hurt: boolean }[] = []; private hintT = 0; private hintQ: string[] = []; private caps: { e: HTMLElement; k: string; t: number }[] = []; private hitT = 0; private ghost = 1; captions = false; lowFlash = false;
  /** Turns {fire} and friends into key labels or icons. */
  keys: (a: string, word?: boolean) => string = (a) => a; insets = { l: 0, t: 0, r: 0, b: 0 };
  constructor(parent: HTMLElement) {
    this.root = el(`<div id="hud" class="off"><div id="cross"><i class="c"></i>${[45, 135, 225, 315].map((a) => `<i class="a" style="--q:${a}deg"></i>`).join('')}<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="22" pathLength="100" stroke-dasharray="0 100"/></svg></div><div id="hitm">${[45, 135, 225, 315].map((a) => `<i style="--q:${a}deg"></i>`).join('')}</div>
<div id="vit"><div class="gauge" id="hp"><small></small>${icon('health')}<div class="bar"><i class="g"></i><i class="f"></i></div><b></b></div><div class="gauge" id="lt"><small></small>${icon('lantern')}<div class="bar"><i class="f"></i><u></u><u></u></div><b></b></div></div>
<div id="arm"><div class="ab"><div class="pip" id="dsh">${icon('dash')}<span class="cd"></span></div><span id="dk"></span></div><div class="ab"><div class="pip" id="flr">${icon('flare')}</div><span id="fk"></span></div><div class="o" id="alt"></div><div class="w" id="wpn"></div></div>
<div id="obj"><p></p><div class="bar"><i class="f"></i></div><small></small></div><div id="score" hidden><b></b><small></small></div><div id="marks"></div><div id="warns"></div><div id="hint"></div><div id="caps"></div><div id="place"><h2></h2><p></p><em></em></div></div>`);
    parent.append(this.root); for (const id of ['cross', 'hitm', 'hp', 'lt', 'arm', 'dsh', 'dk', 'flr', 'fk', 'alt', 'wpn', 'obj', 'score', 'marks', 'warns', 'hint', 'caps', 'place']) this.q[id] = this.root.querySelector(`#${id}`) as HTMLElement;
    for (let i = 0; i < 10; i++) { const m = el(`<div class="mk" hidden><svg class="pr" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength="100" stroke-dasharray="0 100"/></svg><span></span><small></small></div>`); (this.q['marks'] as HTMLElement).append(m); this.mks.push(m); }
    for (let i = 0; i < 6; i++) { const e = el(`<div class="warn" hidden>${ARC}</div>`); (this.q['warns'] as HTMLElement).append(e); this.warns.push({ e, t: 0, a: 0, x: 0, z: 0, id: 0, hurt: false }); }
    onLang(() => { this.last = {}; });
  }
  private set(k: string, val: string | number, f: () => void): void { if (this.last[k] !== val) { this.last[k] = val; f(); } }
  show(on: boolean): void { this.root.classList.toggle('off', !on); }
  /** Key names are written again after a key was changed. */
  relabel(): void { this.last = {}; }
  /** No hint on screen and none waiting. */
  get quiet(): boolean { return !this.hintQ.length && this.hintT <= 0; }
  reset(): void { this.last = {}; this.hintQ = []; this.hintT = 0; (this.q['hint'] as HTMLElement).classList.remove('on'); this.point(''); for (const w of this.warns) w.t = 0; for (const c of this.caps) c.e.remove(); this.caps = []; this.ghost = 1; }
  place(name: string, sub: string, tale = ''): void { const p = this.q['place'] as HTMLElement; p.classList.remove('on'); (p.firstElementChild as HTMLElement).textContent = name; (p.children[1] as HTMLElement).textContent = sub; (p.lastElementChild as HTMLElement).textContent = tale; p.style.animationDuration = `${tale ? 3.4 + tale.length * 0.035 : 3.6}s`; void p.offsetWidth; p.classList.add('on'); }
  hint(k: string): void { if (this.hintQ.includes(k)) return; this.hintQ.push(k); if (this.hintQ.length > 3) this.hintQ.shift(); if (this.hintQ.length > 1) this.hintT = Math.min(this.hintT, 1.2); }
  caption(k: string, x: number, z: number, sim: Sim): void {
    if (!this.captions) return; const p = sim.player, a = wrapAngle(Math.atan2(-(x - p.p.x), -(z - p.p.z)) - p.yaw), dir = Math.abs(a) > 2.4 ? '\u2193' : a > 0.5 ? '\u2190' : a < -0.5 ? '\u2192' : '\u2191', c = this.caps.find((q) => q.k === k), txt = `${dir} ${tk(k)}`; if (c) { c.t = 1.8; c.e.textContent = txt; return; } const e = el('<span></span>'); e.textContent = txt; (this.q['caps'] as HTMLElement).append(e); this.caps.push({ e, k, t: 1.8 }); if (this.caps.length > 3) this.caps.shift()?.e.remove();
  }
  event(e: SimEvent, sim: Sim): void {
    const p = sim.player;
    if (e.k === 'hit' || e.k === 'kill') { if (e.k === 'kill' && sim.encounter.done) return; const h = this.q['hitm'] as HTMLElement, kill = e.k === 'kill'; if (!kill && this.hitT > 0.16) return; h.className = kill ? 'kill' : e.b === 1 ? 'weak' : ''; this.hitT = kill ? 0.26 : 0.14; }
    if (e.k === 'hint') this.hint(e.s);
    if (e.k === 'hurt') this.warn(e.x + Math.sin(e.b), e.z + Math.cos(e.b), true, -1);
    if (e.k === 'windup' || (e.k === 'spawn' && Math.hypot(e.x - p.p.x, e.z - p.p.z) < 9)) { const a = wrapAngle(Math.atan2(-(e.x - p.p.x), -(e.z - p.p.z)) - p.yaw); if (Math.abs(a) > 0.75) this.warn(e.x, e.z, false, 0); }
  }
  private warn(x: number, z: number, hurt: boolean, id: number): void { let b = this.warns[0] as (typeof this.warns)[0]; for (const w of this.warns) { if (w.t > 0 && w.hurt === hurt && Math.hypot(w.x - x, w.z - z) < 1.2) { w.t = 1; return; } if (w.t < b.t) b = w; } b.x = x; b.z = z; b.t = 1; b.hurt = hurt; b.id = id; b.e.style.color = hurt ? '#ff5a3a' : '#a9bcff'; }

  frame(sim: Sim, cam: PerspectiveCamera, w: number, h: number, dt: number, score: number | null, touch: boolean): void {
    const p = sim.player, g = this.q, S = this.set.bind(this), hpF = clamp(p.hp / p.maxHp, 0, 1); this.ghost = Math.max(hpF, this.ghost - dt * 0.35);
    S('hp', Math.ceil(p.hp), () => { const q = g['hp'] as HTMLElement; (q.lastElementChild as HTMLElement).textContent = String(Math.max(0, Math.ceil(p.hp))); (q.querySelector('.f') as HTMLElement).style.transform = `scaleX(${hpF})`; q.classList.toggle('low', hpF < 0.34); }); S('gh', Math.round(this.ghost * 200), () => { ((g['hp'] as HTMLElement).querySelector('.g') as HTMLElement).style.transform = `scaleX(${this.ghost})`; });
    S('lt', Math.round(p.light), () => { const q = g['lt'] as HTMLElement; (q.lastElementChild as HTMLElement).textContent = String(Math.round(p.light)); (q.querySelector('.f') as HTMLElement).style.transform = `scaleX(${p.light / p.maxLight})`; q.classList.toggle('dark', sim.dark); q.classList.toggle('bright', sim.bright); }); S('mx', p.maxLight, () => { const u = (g['lt'] as HTMLElement).querySelectorAll('u'); (u[0] as HTMLElement).style.left = `${3000 / p.maxLight}%`; (u[1] as HTMLElement).style.left = `${7000 / p.maxLight}%`; });
    const cur = p.slots[p.cur] ?? 'snapwick', alt = p.slots[p.cur ? 0 : 1]; S('wp', `${cur}|${alt}|${touch}`, () => { (g['wpn'] as HTMLElement).innerHTML = `${icon(cur)}<small>${tk(`wp.${cur}`)}</small>`; (g['alt'] as HTMLElement).innerHTML = alt && alt !== cur ? `${icon(alt)}<div class="keyed"><kbd>${this.keys('swap')}</kbd></div>` : ''; });
    const md = 1 + (sim.up['twinstep'] ?? 0), rdy = p.dashes > 0; S('ds', `${p.dashes}|${md}`, () => { const q = g['dsh'] as HTMLElement; q.classList.toggle('off', !rdy); q.innerHTML = `${Array.from({ length: md }, (_x, i) => `<span style="opacity:${i < p.dashes ? 1 : 0.35}">${icon('dash')}</span>`).join('')}<span class="cd"></span>`; }); const cd = p.dashes >= md ? 1 : clamp(1 - p.dashCool / PLAYER.dashCool, 0, 1); S('dc', Math.round(cd * 20), () => { ((g['dsh'] as HTMLElement).lastElementChild as HTMLElement).style.transform = `scaleX(${cd})`; }); S('fl', p.light >= sim.flareCost && p.flareCool <= 0 ? 1 : 0, () => { (g['flr'] as HTMLElement).classList.toggle('off', this.last['fl'] === 0); });
    S('ky', touch ? 0 : 1, () => { (g['dk'] as HTMLElement).innerHTML = touch ? '' : this.keys('dash'); (g['fk'] as HTMLElement).innerHTML = touch ? '' : this.keys('flare'); }); S('hn', getLang(), () => { ((g['hp'] as HTMLElement).firstElementChild as HTMLElement).textContent = t('hud.life'); }); const band = sim.dark ? 'hud.dark' : sim.bright ? 'hud.bright' : 'hud.light'; S('ln', `${band}|${getLang()}`, () => { ((g['lt'] as HTMLElement).firstElementChild as HTMLElement).textContent = t(band); });
    // Objective, or the boss's bar.
    const enc = sim.encounter, boss = sim.foes.find((e) => e.alive && e.type === sim.def.boss), key = boss ? `foe.${boss.type}` : `obj.${enc.key}`; S('ob', `${key}|${getLang()}`, () => { const q = g['obj'] as HTMLElement; q.classList.toggle('boss', !!boss); (q.firstElementChild as HTMLElement).textContent = tk(key); const bar = q.querySelector('.bar') as HTMLElement; for (const u of bar.querySelectorAll('u')) u.remove(); if (boss) for (const k of [33.3, 66.6]) { const u = document.createElement('u'); u.style.left = `${k}%`; bar.append(u); } }); const f = boss ? boss.hp / boss.maxHp : enc.done ? 1 : enc.progress; S('of', Math.round(f * 300), () => { ((g['obj'] as HTMLElement).querySelector('.f') as HTMLElement).style.transform = `scaleX(${clamp(f, 0, 1)})`; });
    const sub = boss ? tk(`obj.${enc.key}`) : enc.key === 'lens' ? tk('obj.lens') : ''; S('os', sub, () => { ((g['obj'] as HTMLElement).lastElementChild as HTMLElement).textContent = boss && enc.key === 'boss' ? '' : sub; }); S('od', enc.done ? 1 : 0, () => { (g['obj'] as HTMLElement).style.opacity = enc.done ? '0' : '1'; });
    S('sc', score === null ? -1 : Math.round(score + sim.score), () => { const q = g['score'] as HTMLElement; q.hidden = score === null; (q.firstElementChild as HTMLElement).textContent = num((score ?? 0) + sim.score); }); S('co', sim.combo, () => { ((g['score'] as HTMLElement).lastElementChild as HTMLElement).textContent = sim.combo > 2 ? `\u00d7${sim.combo}` : ''; });
    // Crosshair.
    const wd = WEAPONS[cur], gap = Math.round(clamp(9 + wd.spread * 170 + (p.airborne ? 4 : 0) + (p.cool > 0 && wd.mode !== 'beam' ? 5 * clamp(p.cool * 5, 0, 1) : 0) - (p.charging ? 5 * p.charge : 0), 6, 30)); S('gp', gap, () => { (g['cross'] as HTMLElement).style.setProperty('--gap', `${gap}px`); }); const ring = p.charging ? p.charge : wd.mode === 'beam' ? p.heat : 0; S('rg', Math.round(ring * 40), () => { ((g['cross'] as HTMLElement).querySelector('circle') as SVGElement).setAttribute('stroke-dasharray', `${ring * 100} 100`); }); S('dr', p.light < sim.cost(cur) ? 1 : 0, () => { (g['cross'] as HTMLElement).classList.toggle('dry', this.last['dr'] === 1); });
    this.hitT -= dt; const hm = g['hitm'] as HTMLElement; S('hm', this.hitT > 0 ? 1 : 0, () => { hm.style.opacity = this.hitT > 0 ? '1' : '0'; });
    this.markers(sim, cam, w, h);
    const R = Math.min(w, h); for (const q of this.warns) { if (q.t <= 0) { if (!q.e.hidden) q.e.hidden = true; continue; } q.t -= dt * (q.hurt ? 1.1 : 1.5); const a = wrapAngle(Math.atan2(-(q.x - p.p.x), -(q.z - p.p.z)) - p.yaw); q.e.hidden = false; q.e.style.transform = `rotate(${(-a * 180) / Math.PI}deg) scale(${(R / 720) * (720 / Math.max(500, R)) * (q.hurt ? 1 : 1.18)})`; q.e.style.opacity = String(clamp(q.t * 2, 0, 1) * 0.92); }
    // One hint at a time.
    const hi = g['hint'] as HTMLElement; if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0.3) { hi.classList.remove('on'); this.point(''); } if (this.hintT <= 0) this.hintQ.shift(); } else if (this.hintQ.length && !p.dead) { const k = this.hintQ[0] as string, alt2 = touch && tk(`hint.${k}Touch`) ? `hint.${k}Touch` : `hint.${k}`; const text = tk(alt2); hi.innerHTML = this.fmt(text); hi.classList.add('on'); this.hintT = clamp(2.6 + text.length * 0.05, 5.2, 8); this.point(LOOK[k] ?? ''); }
    for (let i = this.caps.length - 1; i >= 0; i--) { const c = this.caps[i] as (typeof this.caps)[0]; c.t -= dt; if (c.t <= 0) { c.e.remove(); this.caps.splice(i, 1); } }
  }
  fmt(s: string): string { return s.replace(/\{(\w+)\}/g, (_m, a: string) => this.keys(a, true)); }
  /** The part of the display a hint talks about glows while the hint is there. */
  private point(id: string): void { for (const k of ['lt', 'dsh', 'flr', 'alt']) (this.q[k] as HTMLElement).classList.toggle('look', k === id); }
  private markers(sim: Sim, cam: PerspectiveCamera, w: number, h: number): void {
    const p = sim.player, I = this.insets, pad = 44; sim.encounter.markers.forEach((m, i) => {
      const e = this.mks[i]; if (!e) return; if (!m.on || p.dead) { if (!e.hidden) e.hidden = true; return; } v.set(m.x, m.y + 0.5, m.z); const d = Math.hypot(m.x - p.p.x, m.z - p.p.z); v.applyMatrix4(cam.matrixWorldInverse); const behind = v.z > -0.1; v.applyMatrix4(cam.projectionMatrix); let x = v.x, y = v.y; if (behind) { x = -x; y = -y; const k = 1 / Math.max(0.001, Math.abs(x), Math.abs(y)); x *= k * 1.4; y = -1.2; } let sx = (x * 0.5 + 0.5) * w, sy = (0.5 - y * 0.5) * h; const L = I.l + pad, Rr = w - I.r - pad, T = I.t + 74, B = h - I.b - Math.max(96, h * 0.2), edge = sx < L || sx > Rr || sy < T || sy > B; sx = clamp(sx, L, Rr); sy = clamp(sy, T, B);
      if (e.hidden) e.hidden = false; e.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`; const near = !edge && d < 3.4; e.style.opacity = near ? '0.25' : '1'; this.set(`mi${i}`, m.kind, () => { (e.children[1] as HTMLElement).innerHTML = icon(m.kind); }); this.set(`mv${i}`, Math.round(clamp(m.v, 0, 1) * 50), () => { (e.querySelector('circle') as SVGElement).setAttribute('stroke-dasharray', `${clamp(m.v, 0, 1) * 100} 100`); }); this.set(`md${i}`, Math.round(d), () => { (e.lastElementChild as HTMLElement).textContent = `${Math.round(d)} m`; }); this.set(`me${i}`, edge ? 1 : 0, () => { e.classList.toggle('edge', edge); });
    });
  }
  text(k: Key): string { return t(k); }
}
