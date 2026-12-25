import { clamp } from '../core/math.ts';
import type { InputFrame } from '../sim/state.ts';
import { t } from './i18n.ts';
import type { Key } from './i18n.ts';
import type { Action, Settings } from './save.ts';
import { ACTIONS } from './save.ts';

/** Keys that belong to the browser or the page around the game. */
export const RESERVED = /^(Escape|Control|Alt|Meta|OS|F\d|ContextMenu|PrintScreen|Pause|ScrollLock|CapsLock|Dead|Unidentified)/;
let layout: { get(c: string): string | undefined } | null = null;
/** Labels follow the player's keyboard layout where the browser tells us. */
export async function loadLayout(): Promise<void> { try { const k = (navigator as { keyboard?: { getLayoutMap(): Promise<{ get(c: string): string | undefined }> } }).keyboard; if (k) layout = await k.getLayoutMap(); } catch { layout = null; } }
const NAMED: Record<string, Key> = { Mouse0: 'key.mouse0', Mouse1: 'key.mouse1', Mouse2: 'key.mouse2', Wheel: 'key.wheel', Space: 'key.space', ShiftLeft: 'key.shift', ShiftRight: 'key.shiftR', Enter: 'key.enter', ArrowUp: 'key.up', ArrowDown: 'key.down', ArrowLeft: 'key.leftA', ArrowRight: 'key.rightA', Tab: 'key.tab', Backspace: 'key.back' };
export function label(code: string): string { const k = NAMED[code]; if (k) return t(k); const l = layout?.get(code); if (l) return l.toUpperCase(); return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/^Mouse(\d)/, (_m, d: string) => `Mouse ${Number(d) + 1}`); }

export class Input {
  private down = new Set<string>(); private edge = new Set<Action>(); private s: () => Settings; private canvas: HTMLElement; yaw = 0; pitch = 0; locked = false; touch = false;
  /** Set by the game: keys only count while a fight is on screen. */
  live = false; capture: ((code: string) => void) | null = null; onPause: () => void = () => undefined; onLockLost: () => void = () => undefined; onLocked: () => void = () => undefined; private wantLock = false; /** A request still under way that nobody wants any more. */ private drop = false;
  /** Virtual controls. */
  vx = 0; vz = 0; vFire = false; vJump = false;
  constructor(canvas: HTMLElement, s: () => Settings) {
    this.canvas = canvas; this.s = s;
    window.addEventListener('keydown', (e) => { if (this.capture) { if (e.code === 'Escape' || !RESERVED.test(e.code)) { e.preventDefault(); } this.capture(e.code); return; } if (e.ctrlKey || e.metaKey || e.altKey) return; const a = this.actionOf(e.code); if (this.live && (a || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab')) e.preventDefault(); if (e.repeat) return; if (a === 'pause' && (this.live || this.canPause())) { e.preventDefault(); this.onPause(); return; } this.press(e.code); });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); }); window.addEventListener('blur', () => { this.release(); });
    window.addEventListener('mousedown', (e) => { const c = `Mouse${e.button}`; if (this.capture && e.target === document.body) return; if (!this.live) return; if (!this.touch && !this.locked && e.button === 0) { this.lock(); return; } this.press(c); });
    window.addEventListener('mouseup', (e) => { this.down.delete(`Mouse${e.button}`); }); window.addEventListener('contextmenu', (e) => { e.preventDefault(); }); window.addEventListener('wheel', (e) => { if (this.live && Math.abs(e.deltaY) > 1) this.press('Wheel', true); }, { passive: true });
    document.addEventListener('mousemove', (e) => { if (!this.locked || !this.live) return; const k = 0.0021 * this.s().sens, mx = clamp(e.movementX, -400, 400), my = clamp(e.movementY, -400, 400); this.look(-mx * k, -my * k); });
    document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === this.canvas; if (on === this.locked) return; this.locked = on; if (on) { this.wantLock = false; if (this.drop) { this.drop = false; this.unlock(); } else this.onLocked(); } else { this.release(); this.onLockLost(); } }); document.addEventListener('pointerlockerror', () => { this.wantLock = false; });
  }
  canPause: () => boolean = () => false;
  look(dyaw: number, dpitch: number): void { this.yaw += dyaw; this.pitch = clamp(this.pitch + (this.s().invert ? -dpitch : dpitch), -1.45, 1.45); }
  /** Browsers refuse for about a second after Escape; the next click tries again. */
  lock(): void { this.drop = false; if (this.locked || this.wantLock || this.touch) return; this.wantLock = true; try { const c = this.canvas as HTMLElement & { requestPointerLock(o?: unknown): Promise<void> | undefined }; const p = c.requestPointerLock({ unadjustedMovement: true }); p?.catch(() => { try { const q = c.requestPointerLock(); q?.catch(() => { this.wantLock = false; }); } catch { this.wantLock = false; } }); } catch { this.wantLock = false; } window.setTimeout(() => { this.wantLock = false; }, 900); }
  /** The browser confirms this later. Counting the pointer as free at once keeps that late message from pausing a game that has already gone on. */
  unlock(): void { if (!this.locked) { this.drop = this.wantLock || this.drop; return; } this.locked = false; this.release(); document.exitPointerLock(); }
  release(): void { this.down.clear(); this.edge.clear(); this.vx = this.vz = 0; this.vFire = this.vJump = false; }
  private actionOf(code: string): Action | undefined { const k = this.s().keys; return ACTIONS.find((a) => k[a].includes(code)); }
  private press(code: string, tap = false): void { if (!this.live) return; if (!tap) this.down.add(code); const a = this.actionOf(code); if (a) this.edge.add(a); }
  tap(a: Action): void { this.edge.add(a); }
  private held(a: Action): boolean { const k = this.s().keys[a]; return this.down.has(k[0]) || (k[1] !== '' && this.down.has(k[1])); }
  /** Input for one simulation step; presses last until a step has seen them, however slow the frame. */
  read(o: InputFrame): InputFrame {
    let x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0) + this.vx, z = (this.held('fwd') ? 1 : 0) - (this.held('back') ? 1 : 0) + this.vz; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } o.mx = x; o.mz = z; o.yaw = this.yaw; o.pitch = this.pitch; const e = this.edge; o.fire = this.held('fire') || e.has('fire') || this.vFire; o.dash = e.has('dash'); o.jump = e.has('jump'); o.jumpHeld = this.held('jump') || this.vJump; o.swap = e.has('swap'); o.flare = e.has('flare'); e.clear(); return o;
  }
}
