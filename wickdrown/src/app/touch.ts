import { clamp } from '../core/math.ts';
import { icon } from '../ui/icons.ts';
import { el } from '../ui/hud.ts';
import type { Input } from './input.ts';
import type { Settings, TouchButton } from './save.ts';

const BTN: readonly TouchButton[] = ['fire', 'dash', 'jump', 'flare', 'swap'];
/** Virtual controls: a stick that appears under the left thumb, the rest of the screen looks around. */
export class Touch {
  readonly root: HTMLElement; private stick: HTMLElement; private knob: HTMLElement; private btn = {} as Record<TouchButton, HTMLElement>; private s: () => Settings; private input: Input; private move: { id: number; x: number; y: number } | null = null; private looks = new Map<number, { x: number; y: number; b: TouchButton | null }>(); active = false; looking = 0; slow = 1; edit = false; private k = 1; onPause: () => void = () => undefined; onEdit: () => void = () => undefined; hasSwap = true;
  constructor(parent: HTMLElement, input: Input, s: () => Settings) {
    this.input = input; this.s = s; this.root = el('<div id="touch" hidden><div id="stick"><i></i></div></div>'); this.stick = this.root.firstElementChild as HTMLElement; this.knob = this.stick.firstElementChild as HTMLElement; for (const b of BTN) { const e = el(`<div class="tb ${b}">${icon(b)}</div>`); this.btn[b] = e; this.root.append(e); } const ps = el(`<button id="tpause">${icon('pause')}</button>`); ps.addEventListener('click', () => { this.onPause(); }); this.root.append(ps); parent.append(this.root);
    const r = this.root; r.addEventListener('pointerdown', (e) => { this.start(e); }); r.addEventListener('pointermove', (e) => { this.moved(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) r.addEventListener(n, (e) => { this.end(e); });
    for (const n of ['touchstart', 'touchmove', 'touchend']) r.addEventListener(n, (e) => { if ((e.target as HTMLElement).id !== 'tpause' && !(e.target as HTMLElement).closest('#tpause') && e.cancelable) e.preventDefault(); }, { passive: false });
    for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, (e) => { e.preventDefault(); });
  }
  show(on: boolean): void { this.root.hidden = !on; if (!on) this.clear(); }
  clear(): void { this.move = null; this.looks.clear(); this.stick.classList.remove('on'); for (const b of BTN) this.btn[b].classList.remove('down'); const i = this.input; i.vx = i.vz = 0; i.vFire = i.vJump = false; }
  /** Puts the buttons where the settings say; distances scale with the screen height. */
  layout(w: number, h: number, ins: { r: number; b: number }): void { this.k = clamp(Math.min(w, h) / 390, 0.82, 1.7); for (const b of BTN) { const [x, y] = this.s().buttons[b], e = this.btn[b]; e.style.setProperty('--tk', String(this.k)); e.style.left = `${clamp(w - ins.r - x * this.k, 30, w - 30)}px`; e.style.top = `${clamp(h - ins.b - y * this.k, 30, h - 30)}px`; } this.stick.style.setProperty('--tk', String(this.k)); }
  state(b: TouchButton, off: boolean): void { this.btn[b].classList.toggle('off', off); }
  /** A button without a use, such as the swap with a single weapon, is not there; only the editor shows all. */
  gone(b: TouchButton, gone: boolean): void { this.btn[b].classList.toggle('gone', gone); }
  private hit(x: number, y: number): TouchButton | null { let best: TouchButton | null = null, bd = 1.25; for (const b of BTN) { const r = this.btn[b].getBoundingClientRect(), d = r.width ? Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) / (r.width / 2) : 9; if (d < bd) { bd = d; best = b; } } return best; }
  private start(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('#tpause')) return; e.preventDefault(); try { this.root.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ } const x = e.clientX, y = e.clientY, b = this.hit(x, y); if (this.edit) { if (b) this.looks.set(e.pointerId, { x, y, b }); return; }
    if (b) { this.btn[b].classList.add('down'); if (b === 'fire') this.input.vFire = true; else { this.input.tap(b); if (b === 'jump') this.input.vJump = true; } this.looks.set(e.pointerId, { x, y, b }); return; }
    if (x < window.innerWidth * 0.45 && !this.move) { this.move = { id: e.pointerId, x, y }; this.stick.style.left = `${x}px`; this.stick.style.top = `${y}px`; this.knob.style.transform = ''; this.stick.classList.add('on'); } else this.looks.set(e.pointerId, { x, y, b: null });
  }
  private moved(e: PointerEvent): void {
    const m = this.move; if (m && e.pointerId === m.id) { const R = 50 * this.k; let dx = e.clientX - m.x, dy = e.clientY - m.y; const d = Math.hypot(dx, dy); if (d > R * 1.5) { m.x += dx * (1 - (R * 1.5) / d); m.y += dy * (1 - (R * 1.5) / d); this.stick.style.left = `${m.x}px`; this.stick.style.top = `${m.y}px`; } const c = Math.min(1, d / R), dead = 0.14, v = c < dead ? 0 : (c - dead) / (1 - dead); dx = d ? dx / d : 0; dy = d ? dy / d : 0; this.input.vx = dx * v; this.input.vz = -dy * v; this.knob.style.transform = `translate(${(dx * Math.min(d, R)) / this.k}px,${(dy * Math.min(d, R)) / this.k}px)`; return; }
    const l = this.looks.get(e.pointerId); if (!l) return; const dx = e.clientX - l.x, dy = e.clientY - l.y; l.x = e.clientX; l.y = e.clientY;
    if (this.edit) { if (l.b) { const s = this.s().buttons[l.b]; s[0] = clamp(s[0] - dx / this.k, 30, 900); s[1] = clamp(s[1] - dy / this.k, 30, 700); this.onEdit(); } return; }
    // Fast swipes turn further than slow ones; a target under the crosshair slows both.
    const sp = Math.hypot(dx, dy), acc = 1 + clamp((sp - 5) / 26, 0, 0.9), k = 0.0052 * this.s().touchSens * acc * this.slow / clamp(this.k, 0.9, 1.4); this.looking = 0.12; this.input.look(-dx * k, -dy * k * 0.82);
  }
  private end(e: PointerEvent): void { if (this.move?.id === e.pointerId) { this.move = null; this.stick.classList.remove('on'); this.input.vx = this.input.vz = 0; } const l = this.looks.get(e.pointerId); if (!l) return; this.looks.delete(e.pointerId); if (l.b) { this.btn[l.b].classList.remove('down'); if (l.b === 'fire') this.input.vFire = false; if (l.b === 'jump') this.input.vJump = false; } }
}
