import { AudioEngine } from '../audio/engine.ts';
import { Cues } from '../audio/cues.ts';
import type { Preset } from '../render/gfx.ts';
import { Stage } from '../render/stage.ts';
import { CAMPAIGN } from '../sim/data.ts';
import type { EncounterDef, WeaponId } from '../sim/data.ts';
import { DT, Sim } from '../sim/sim.ts';
import { emptyInput } from '../sim/state.ts';
import type { InputFrame } from '../sim/state.ts';
import { buildArena } from '../world/arenas/index.ts';
import type { LevelData } from '../world/builder.ts';
import { Hud } from '../ui/hud.ts';
import { glyph } from '../ui/glyph.ts';
import { icon } from '../ui/icons.ts';
import { Screens } from '../ui/screens.ts';
import type { Host } from '../ui/screens.ts';
import { Aim } from './aim.ts';
import { Coach } from './coach.ts';
import { langOf, onLang, setLang, t, tk } from './i18n.ts';
import { Input, loadLayout } from './input.ts';
import { book, levelOf, unlockAt } from './meta.ts';
import { above, BELOW, Governor, measure, pace, rigOf, START } from './quality.ts';
import { addTally, dayOf, encounterAt, hashText, newRun, offerUpgrades, offerWeapons, progress, takeUpgrade, takeWeapon, wonEncounter } from './run.ts';
import type { Mode, RunState } from './run.ts';
import type { Action, Settings } from './save.ts';
import { Store } from './save.ts';
import { LENGTH, shotAt, SOUNDS } from './story.ts';
import { Sdk } from './sdk.ts';
import { Touch } from './touch.ts';

export type State = 'boot' | 'title' | 'play' | 'wake' | 'pause' | 'reward' | 'dead' | 'done' | 'load' | 'error' | 'story';
/** Creatures that may appear although no roster names them. */
const PARTS: Record<string, string[]> = { cantor: ['hand', 'chorister'], quench: ['hand'], tidewright: ['mirebringer'], index: [] };
const typesOf = (d: EncounterDef): string[] => [...new Set(['husk', 'moth', ...d.roster.map((r) => r.t), ...(d.boss ? [d.boss, ...(PARTS[d.boss] ?? [])] : []), ...(d.type === 'flee' ? ['hand'] : [])])];
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const raf = (): Promise<void> => new Promise((r) => { requestAnimationFrame(() => { r(); }); });

export class Game implements Host {
  readonly sdk = new Sdk(); readonly store = new Store(this.sdk); readonly audio = new AudioEngine(); readonly stage: Stage; readonly input: Input; readonly touchUi: Touch; readonly hud: Hud; readonly screens: Screens; private cues = new Cues(this.audio); private aim = new Aim(); private coach = new Coach(); readonly gov = new Governor();
  state: State = 'boot'; sim!: Sim; def!: EncounterDef; current: RunState | null = null; touch = false; private level: LevelData | null = null; private arena = ''; private light: Uint8Array | null = null; private lights = new Map<string, Promise<Uint8Array | null>>(); private levels = new Map<string, LevelData>();
  private acc = 0; private lastT = 0; private freeze = 0; private frameIn: InputFrame = emptyInput(); private endT = 0; private glide = 9; private busy = false; private safe!: HTMLElement; private ins = { l: 0, t: 0, r: 0, b: 0 }; private preset: Preset = START; private pace = 0; private rig = ''; private booked = false; private back = 'title'; private idle = 0; private w = 1; private h = 1; private lockT = 0; steps = 0; frames = 0;
  /** Replaces the player's input in automatic tests. */
  pilot: ((s: Sim) => InputFrame) | null = null; speed = 1;
  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.stage = new Stage(canvas); this.input = new Input(canvas, () => this.store.data.settings); this.hud = new Hud(ui); this.touchUi = new Touch(ui, this.input, () => this.store.data.settings); this.screens = new Screens(ui, this); this.safe = document.createElement('div'); this.safe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:var(--st);right:var(--sr);bottom:var(--sb);left:var(--sl)'; ui.append(this.safe);
    this.hud.keys = (a, word) => (this.touch ? icon(a) : glyph(this.store.data.settings.keys[a as Action]?.[0] ?? '', word));
    this.cues.caption = (k, x, z) => { this.hud.caption(k, x, z, this.sim); };
  }
  // ---- Host
  data(): Store['data'] { return this.store.data; } run(): RunState | null { return this.current; } muted(): boolean { return this.sdk.muted; } power(): Preset { return this.preset; } sound(n: string): void { this.audio.play(n, { gain: 0.8, wet: 0.2 }); }

  async start(): Promise<void> {
    const S = this.sdk; this.screens.boot(); S.loadingStart(); this.listen(); S.onLate(() => { const saved = this.store.late(), was = this.touch; if (saved) { this.applyAll(); this.resize(); } this.setTouch(S.device() !== 'desktop'); if (this.state === 'title') { if (saved) void this.toTitle(); else if (was !== this.touch) this.showTitle(); } }); const p = this.boot(); const sdk = S.start(3500); void loadLayout(); await sdk; this.store.load(); this.applyAll(); this.resize(); await p;
    const d = this.store.data; this.setTouch(S.device() !== 'desktop'); this.resize();
    this.current = d.run; if (!d.run) this.current = newRun('campaign', (Date.now() ^ 0x9e3779b9) >>> 0, d.settings.difficulty, levelOf(d.xp)); await this.prepareRun(0.35); await this.pickQuality(); await this.stage.prepare(this.sim); this.screens.progress(1); S.loadingStop(); this.lastT = performance.now(); requestAnimationFrame(this.tick); this.showTitle(); if (d !== this.store.data) void this.toTitle(); /* the save of the platform came while the arena was built */ void this.audio.load().then(() => this.ahead());
  }
  /** Fingers or mouse and keys. Works at any time; an open screen keeps its words until it is drawn again, so that the tap that caused this still finds its button. */
  private setTouch(on: boolean): void { if (on === this.touch) return; this.touch = this.input.touch = on; document.body.classList.toggle('is-touch', on); if (on) this.input.unlock(); if (this.state === 'play') this.touchUi.show(on); this.resize(); }
  private async boot(): Promise<void> { await Promise.all([this.stage.init(), this.stage.loadGiant(), document.fonts.load("600 20px 'Grenze Gotisch'").catch(() => undefined), document.fonts.load("500 20px 'Grenze'").catch(() => undefined), document.fonts.load("700 20px 'Grenze'").catch(() => undefined)]); this.screens.progress(0.35); }
  /** Starts on the player's own level, or else on Medium or on what Automatic has found out on this very device. */
  private wanted(): Preset {
    const d = this.store.data, s = d.settings; this.rig = rigOf([this.sdk.device(), navigator.hardwareConcurrency || 0, Math.max(screen.width, screen.height), Math.min(screen.width, screen.height)]); if (d.rig !== this.rig) { d.rig = this.rig; d.tier = d.top = ''; }
    return s.quality === 'auto' ? d.tier || START : s.quality;
  }
  private async pickQuality(): Promise<void> { this.preset = this.wanted(); if (this.stage.setPreset(this.preset)) await this.openStage(); this.pace = await pace(); }
  /** Automatic goes one level down at once, in the middle of a fight if need be: what costs most goes immediately, finer surfaces go with the next arena. */
  private lower(): void { const d = this.store.data, p = BELOW[this.preset]; if (p === this.preset) return; d.tier = d.top = this.preset = p; this.stage.setPreset(p); this.gov.fresh(this.stage.gfx); this.stage.resize(this.w, this.h); this.store.soon(); }
  /** Between two fights, behind the black picture: a device with room to spare gets the next level. */
  private async raise(): Promise<void> {
    const d = this.store.data; if (d.settings.quality !== 'auto' || this.gov.calm < 20 || (this.touch && this.preset === START)) return; const ms = await measure(() => { this.stage.frame(this.sim, 1, 0.001); }, this.stage.gfx.r.getContext()), p = above(this.preset, ms, this.touch, navigator.hardwareConcurrency || 4, d.top); this.gov.fresh(this.stage.gfx); if (!p) return;
    d.tier = this.preset = p; if (this.stage.setPreset(p)) await this.openStage(); else this.stage.resize(this.w, this.h); await this.stage.prepare(this.sim); this.store.soon();
  }
  private listen(): void {
    // Whatever the device said about itself: who touches the picture plays by touch. On CrazyGames the platform alone decides, because of laptops with touch screens.
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touch && !this.sdk.official) this.setTouch(true); }, { capture: true, passive: true });
    const wake = (): void => { this.audio.unlock(); }; for (const n of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(n, wake, { capture: true, passive: true });
    window.addEventListener('resize', () => { this.resize(); }); window.addEventListener('orientationchange', () => { setTimeout(() => { this.resize(); }, 250); });
    document.addEventListener('visibilitychange', () => { const h = document.visibilityState === 'hidden'; this.audio.setHidden(h); if (h) { this.asleep(); this.store.now(); } else this.lastT = performance.now(); }); window.addEventListener('pagehide', () => { this.store.now(); }); window.addEventListener('blur', () => { this.asleep(); });
    this.input.canPause = () => this.state === 'pause'; this.input.onPause = () => { if (this.state === 'play' || this.state === 'wake') this.pause(); else if (this.state === 'pause' && this.screens.name === 'pause') this.act('resume'); }; this.touchUi.onPause = () => { if (this.state === 'play') this.pause(); };
    this.input.onLockLost = () => { if (this.state === 'story') { this.endStory(); return; } if (this.state !== 'play') return; if (document.hasFocus() && document.visibilityState === 'visible') this.pause(); else this.asleep(); }; this.input.onLocked = () => { if (this.state === 'wake') this.go(); else if (this.state !== 'play' && this.state !== 'story') this.input.unlock(); };
    this.touchUi.onEdit = () => { this.touchUi.layout(this.w, this.h, this.ins); this.store.soon(); }; this.sdk.onMute((m) => { this.audio.setMuted(m); if (this.screens.name === 'settings') this.screens.redraw(); }); onLang(() => { this.screens.redraw(); });
    const skip = (e: Event): void => { if (this.state !== 'story' || this.told < 0.7 || (e instanceof KeyboardEvent && (e.repeat || e.ctrlKey || e.metaKey || e.altKey))) return; e.preventDefault(); this.endStory(); }; window.addEventListener('keydown', skip); window.addEventListener('pointerdown', skip);
    const c = this.stage.gfx.canvas; c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stage.gfx.lost = true; if (this.state === 'play') this.asleep(); this.idle = -1e9; this.screens.toast('danger', t('err.lost'), ''); window.setTimeout(() => { if (this.stage.gfx.lost) { this.store.now(); this.screens.error('err.lost', true); this.state = 'error'; } }, 6000); });
    c.addEventListener('webglcontextrestored', () => { void (async () => { this.stage.gfx.lost = false; this.stage.gfx.resize(this.w, this.h); await this.openStage(); await this.stage.prepare(this.sim); if (this.state === 'error') this.showTitle(); this.lastT = performance.now(); })(); });
  }
  private resize(): void {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight); this.w = w; this.h = h; this.stage.resize(w, h); const r = this.safe.getBoundingClientRect(); this.ins = { l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.max(0, w - r.right), b: Math.max(0, h - r.bottom) }; this.hud.insets = this.ins; this.touchUi.layout(w, h, this.ins); this.gov.reset();
  }
  // ---- settings
  changed(k: keyof Settings): void { this.apply(k); if (k === 'keys') this.hud.relabel(); if (k === 'quality') void this.requality(); if (k === 'res') { this.gov.fresh(this.stage.gfx); this.stage.resize(this.w, this.h); } this.store.soon(); }
  private applyAll(): void { for (const k of ['lang', 'master', 'shake', 'subs', 'brightness', 'difficulty', 'buttons', 'res'] as (keyof Settings)[]) this.apply(k); }
  private apply(k: keyof Settings): void {
    const s = this.store.data.settings; if (k === 'lang') setLang(s.lang === 'auto' ? langOf(this.sdk.locale() ?? navigator.language) : s.lang); if (k === 'master' || k === 'music' || k === 'sfx') { this.audio.setVolume(s.master, s.music, s.sfx); this.audio.setMuted(this.sdk.muted); }
    if (k === 'shake' || k === 'bob' || k === 'flashes' || k === 'fov') { const o = this.stage.opt; o.shake = s.shake; o.bob = s.bob; o.flashes = !s.flashes; o.fov = s.fov; } if (k === 'subs') this.hud.captions = s.subs; if (k === 'res') this.stage.gfx.res = s.res; if (k === 'brightness' && this.stage.level) this.stage.gfx.grade.uExp.value = this.stage.level.look.exposure * s.brightness; if (k === 'buttons') this.touchUi.layout(this.w, this.h, this.ins); if (k === 'difficulty' && this.current && this.current.mode !== 'daily') { this.current.difficulty = s.difficulty; if (this.sim) this.sim.difficulty = s.difficulty; } if (k === 'keys') this.hud.reset();
  }
  private async requality(): Promise<void> { const s = this.store.data.settings, d = this.store.data; if (s.quality === 'auto') d.top = ''; /* chosen again: a new chance */ const p = s.quality === 'auto' ? d.tier || START : s.quality; this.gov.fresh(this.stage.gfx); this.preset = p; if (this.stage.setPreset(p)) await this.openStage(); else this.stage.resize(this.w, this.h); this.gov.reset(); }

  // ---- loading arenas
  private bake(id: string): Promise<Uint8Array | null> { let p = this.lights.get(id); if (!p) { p = fetch(`./data/light/${id}.bin`).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null)).catch(() => null); this.lights.set(id, p); } return p; }
  private build(id: string): LevelData { let l = this.levels.get(id); if (!l) { l = buildArena(id); this.levels.set(id, l); if (this.levels.size > 3) for (const k of this.levels.keys()) if (k !== id && k !== this.arena) { this.levels.delete(k); this.lights.delete(k); break; } } return l; }
  private newSim(): void { const r = this.current as RunState, e = encounterAt(r, this.store.data.regions); if (!e) throw new Error('no encounter'); this.def = e.def; this.level = this.build(e.def.arena); this.sim = new Sim({ level: this.level, def: e.def, seed: e.seed, difficulty: r.difficulty, upgrades: { ...r.up }, slots: [...r.slots], threat: e.threat, ...(r.mode === 'campaign' ? {} : { endless: r.step }) }); this.booked = false; this.endT = 0; this.acc = 0; this.freeze = 0; this.input.yaw = this.sim.player.yaw; this.input.pitch = this.sim.player.pitch; this.hud.reset(); this.audio.stopLoops(); }
  private async openStage(): Promise<void> { await this.stage.open(this.level as LevelData, this.sim, this.light, typesOf(this.def)); this.apply('brightness'); this.audio.setRegion((this.level as LevelData).region); this.cues.ground = this.def.arena === 'v_harbour' || this.def.arena === 'v_weir' || (this.level as LevelData).region === 2 ? 'wood' : 'stone'; }
  /** Loads what the current run needs next. */
  private async prepareRun(from = 0): Promise<void> { const r = this.current as RunState, e = encounterAt(r, this.store.data.regions); if (!e) return; const l = this.bake(e.def.arena); this.newSim(); this.screens.progress(from + 0.2); this.light = await l; this.arena = e.def.arena; await this.openStage(); this.screens.progress(from + 0.5); }
  /** Fetches the next arena's files while the player is busy. */
  private ahead(): void { const r = this.current; if (!r) return; const e = encounterAt({ ...r, step: r.step + 1 }, this.store.data.regions); if (!e) return; void this.bake(e.def.arena); void this.stage.creatures.load(typesOf(e.def)).catch(() => undefined); }
  private async travel(): Promise<void> {
    if (this.busy) return; this.busy = true; this.state = 'load'; this.screens.fade(true); this.hud.show(false); this.touchUi.show(false); [this.pace] = await Promise.all([pace(), wait(320)]); this.screens.clear(); try { await this.prepareRun(); await this.stage.prepare(this.sim); await this.raise(); await raf(); } catch { this.busy = false; this.state = 'error'; this.screens.fade(false); this.screens.error('err.load', true); return; }
    this.busy = false; this.lastT = performance.now(); this.gov.reset(); this.screens.fade(false); this.begin(false); this.ahead();
  }

  // ---- states
  private showTitle(): void { const d = this.store.data, r = d.run, first = !r && d.regions === 0 && d.xp === 0; this.state = 'title'; this.hud.show(false); this.touchUi.show(false); this.input.live = false; this.input.unlock(); this.stage.showVm = false; this.stage.time += 20; this.idle = 0; const n = r ? CAMPAIGN[r.step] : null; this.screens.title(first, n ? t('title.where', tk(`region.${n.region}`), tk(`enc.${n.id}`)) : ''); this.sdk.context(null); }
  private async toTitle(): Promise<void> { if (this.busy) return; this.sdk.gameplay(false); this.audio.stopLoops(); const d = this.store.data; this.store.now(); const want = d.run ?? newRun('campaign', (Date.now() ^ 0x9e3779b9) >>> 0, d.settings.difficulty, levelOf(d.xp)); this.busy = true; this.state = 'load'; this.screens.fade(true); this.hud.show(false); this.touchUi.show(false); await wait(300); this.current = want; try { const p = this.wanted(); if (p !== this.preset) { this.preset = p; this.stage.setPreset(p); this.gov.fresh(this.stage.gfx); } await this.prepareRun(); await this.stage.prepare(this.sim); } catch { this.busy = false; this.state = 'error'; this.screens.fade(false); this.screens.error('err.load', true); return; } this.busy = false; this.screens.fade(false); this.showTitle(); }
  /** The player takes over, in a scene that is already on screen. */
  private begin(fromTitle: boolean): void {
    const r = this.current as RunState; this.screens.clear(); if (r.pending.length) { this.reward(); return; } this.stage.showVm = true; this.glide = fromTitle ? 0 : 9; this.idle = 0; if (!fromTitle) this.stage.glimpse = null; this.sdk.context({ mode: r.mode, region: this.def.region + 1, encounter: r.step + 1, difficulty: r.difficulty });
    if (!this.def.opening) this.hud.place(r.mode === 'campaign' && this.def.type !== 'boss' ? tk(`enc.${this.def.id}`) : r.mode === 'campaign' ? tk(`foe.${this.def.boss ?? ''}`) : t('hud.wave', r.step + 1), r.mode === 'campaign' ? tk(`region.${this.def.region}`) : tk(`enc.${this.def.id}`), r.mode === 'campaign' ? tk(`tale.${this.def.id}`) : ''); this.save(); this.go();
  }
  private go(): void { this.state = 'play'; this.screens.clear(); this.input.release(); this.input.live = true; this.input.lock(); this.lockT = 0; this.lastT = performance.now(); this.acc = 0; this.hud.show(true); this.touchUi.show(this.touch); this.touchUi.root.classList.remove('edit'); this.touchUi.edit = false; this.sdk.gameplay(true); this.gov.reset(); }
  // ---- the opening scene
  private told = 0; private lead = true;
  /** Shows how the sun was lost. `lead`: it leads into the first fight; otherwise it was asked for in the menu and returns there. */
  private async tellStory(lead: boolean): Promise<void> {
    if (this.busy) return; this.busy = true; this.lead = lead; this.state = 'load'; if (lead) this.input.lock(); /* the browser grants this only right after a click */ this.screens.fade(true); await wait(320);
    if (!lead) { this.current = newRun('campaign', 77, 'flame', 1); this.current.pending = []; try { await this.prepareRun(); await this.stage.prepare(this.sim); } catch { this.busy = false; this.state = 'error'; this.screens.fade(false); this.screens.error('err.load', true); return; } }
    this.busy = false; this.told = 0; this.state = 'story'; this.stage.day = 1; this.stage.rise = { up: 0, drink: 0 }; this.screens.story(); this.screens.fade(false); this.lastT = performance.now(); this.sdk.context(null);
  }
  private story(dt: number): void {
    const S = this.stage, was = this.told, now = (this.told = was + dt), q = shotAt(now), p = this.sim.player; for (const s of SOUNDS) if (was < s.at && now >= s.at) this.audio.play(s.name, { gain: s.gain, rate: s.rate ?? 1, pri: 9, wet: 1 }); if (now > 3.4 && now < 7) S.shake(dt * 1.7);
    S.day = q.day; S.rise = { up: q.rise, drink: q.drink }; S.showVm = q.hands > 0; S.vm.raise = q.hands; this.screens.tell(q.line);
    // One movement: over the roofs, closer to the giant, then down into the player's eyes.
    const l = S.level?.look.sun ?? [0, 0.1, -1], a = Math.atan2(l[0], l[2]) + (this.w > this.h ? 0.2 * (1 - q.near) : 0), e = q.eyes, V = this.level?.view, bx = V ? V[0] : p.p.x, by = (V ? V[1] : p.p.y) + 5.2 - now * 0.12, bz = V ? V[2] : p.p.z, dy = 0.2 + q.near * 0.1, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), m = (u: number, v: number): number => u + (v - u) * e;
    S.glimpse = { x: m(bx, p.p.x), y: m(by, p.p.y + 1.58), z: m(bz, p.p.z), dx: m(Math.sin(a), fx), dy: m(dy, 0), dz: m(Math.cos(a), fz), fov: m((this.w > this.h ? 62 : 78) - q.near * 16, S.opt.fov) };
    if (now >= LENGTH) this.endStory(true);
  }
  private endStory(full = false): void {
    if (this.state !== 'story') return; const S = this.stage; S.day = 0; S.rise = null; S.vm.raise = 1; this.store.data.known['story'] = 1; if (!this.lead) { this.state = 'title'; S.glimpse = null; void this.toTitle(); return; } this.begin(!full);
  }
  /** Focus went elsewhere: everything stands still, but this is not a pause in the sense of the platform. */
  private asleep(): void { if (this.state !== 'play' || this.pilot) return; this.state = 'wake'; this.input.release(); this.input.unlock(); this.touchUi.clear(); this.audio.stopLoops(); this.screens.wake(); }
  private pause(): void { this.state = 'pause'; this.input.live = false; this.input.release(); this.touchUi.show(false); this.input.unlock(); this.sdk.gameplay(false); this.audio.stopLoops(); this.audio.mood(0, false, true, false); this.screens.pause(); this.store.now(); }
  private save(): void { const d = this.store.data, r = this.current; if (!r) return; if (r.mode === 'campaign') d.run = r; else d.endless = r; this.store.now(); }
  private reward(): void {
    const r = this.current as RunState, k = r.pending[0]; this.input.live = false; this.input.unlock(); this.touchUi.show(false); this.hud.show(false); if (!k) { this.afterReward(); return; } this.state = 'reward';
    if (k === 'weapon') { const def = r.mode === 'campaign' ? (CAMPAIGN[r.step - 1] ?? null) : null, l = offerWeapons(r, def); if (!l.length) { r.pending.shift(); this.reward(); return; } this.screens.weapons(l, r.slots[this.hand] ?? r.slots[0], r.slots[1] === null); return; }
    const l = offerUpgrades(r, r.mode === 'daily' ? 99 : levelOf(this.store.data.xp)); if (!l.length) { r.pending.shift(); this.reward(); return; } this.screens.upgrades(l, k === 'start', r.rerolls);
  }
  private hand: 0 | 1 = 0; private freshSim = false;
  private afterReward(): void { this.save(); if (this.freshSim) { this.freshSim = false; this.newSim(); this.stage.restart(this.sim); this.begin(false); } else void this.travel(); }
  private launch(mode: Mode): void { const d = this.store.data, L = levelOf(d.xp); let r: RunState; if (mode === 'daily') { const day = dayOf(Date.now()); r = d.endless?.mode === 'daily' && d.endless.day === day ? d.endless : newRun('daily', hashText(day), 'flame', 1, day); } else r = d.endless?.mode === 'endless' ? d.endless : newRun('endless', (Date.now() ^ 0x51f15e) >>> 0, d.settings.difficulty, L); this.current = r; this.save(); if (r.pending.length && r.step === 0) { this.stage.showVm = false; this.reward(); } else void this.travel(); }
  private retry(): void { const r = this.current as RunState; void r; this.newSim(); this.stage.restart(this.sim); this.begin(false); }

  act(a: string, v = ''): void {
    const d = this.store.data, r = this.current;
    switch (a) {
      case 'start': if (this.state === 'title') { if (r?.pending.length) { this.freshSim = true; this.reward(); } else if (this.def.opening && !d.known['story'] && !this.pilot) void this.tellStory(true); else this.begin(true); } break; case 'story': if (this.state === 'title') void this.tellStory(false); break;
      case 'asknew': this.screens.confirmNew(); break; case 'title': if (this.state === 'title') this.showTitle(); break;
      case 'new': d.run = null; this.current = newRun('campaign', (Date.now() ^ 0x9e3779b9) >>> 0, d.settings.difficulty, levelOf(d.xp)); this.save(); if (this.current.pending.length) this.reward(); else void this.travel(); break;
      case 'endless': this.launch('endless'); break; case 'daily': this.launch('daily'); break; case 'again': { const m = r?.mode ?? 'endless'; d.endless = null; this.launch(m); break; }
      case 'resume': if (this.touch || this.input.locked || this.pilot) this.go(); else { this.state = 'wake'; this.screens.wake(); this.input.live = true; this.input.lock(); this.lockT = 0; } break;
      case 'restart': case 'rekindle': this.retry(); break; case 'easier': d.settings.difficulty = d.settings.difficulty === 'ash' ? 'flame' : 'ember'; this.changed('difficulty'); this.retry(); break;
      case 'menu': void this.toTitle(); break; case 'deeds': this.screens.deeds(); break;
      case 'settings': this.back = this.state === 'pause' ? 'backpause' : 'title'; this.screens.settings(this.back); break; case 'help': this.screens.help(this.state === 'pause' ? 'backpause' : 'title'); break; case 'backpause': this.store.now(); this.screens.pause(); break;
      case 'capture': this.input.capture = (c) => { this.screens.bound(c); if (!this.screens.capture) setTimeout(() => { this.input.capture = null; }, 0); }; this.grabMouse(); break;
      case 'editbuttons': this.touchUi.show(true); this.touchUi.edit = true; this.touchUi.root.classList.add('edit'); this.screens.editButtons(); break; case 'editdone': this.touchUi.edit = false; this.touchUi.root.classList.remove('edit'); this.touchUi.show(false); this.store.now(); this.screens.settings(this.back); break;
      case 'take': if (r && this.state === 'reward') { takeUpgrade(r, v); this.audio.play('uiTake', { gain: 0.8 }); this.save(); this.reward(); } break;
      case 'arm': if (r && this.state === 'reward') { takeWeapon(r, (v || null) as WeaponId | null, this.hand); if (v) this.audio.play('uiTake', { gain: 0.8 }); this.save(); this.reward(); } break;
      case 'reroll': if (r && r.rerolls > 0 && this.state === 'reward') { r.rerolls--; r.reroll++; this.save(); this.reward(); } break;
      case 'next': this.reward(); break; case 'reload': location.reload(); break; default: break;
    }
  }
  /** While a key is being bound, mouse buttons and the wheel count as well. */
  private grabMouse(): void { setTimeout(() => { const f = (e: MouseEvent): void => { if (!this.screens.capture) { off(true); return; } e.preventDefault(); e.stopPropagation(); this.screens.bound(`Mouse${e.button}`); off(); this.input.capture = null; }, g = (): void => { if (!this.screens.capture) { off(true); return; } this.screens.bound('Wheel'); off(); this.input.capture = null; }, swallow = (e: Event): void => { e.stopPropagation(); e.preventDefault(); }, off = (now = false): void => { window.removeEventListener('mousedown', f, true); window.removeEventListener('wheel', g, true); if (now) window.removeEventListener('click', swallow, true); else setTimeout(() => { window.removeEventListener('click', swallow, true); }, 60); }; window.addEventListener('mousedown', f, true); window.addEventListener('wheel', g, true); window.addEventListener('click', swallow, true); }, 30); }

  // ---- outcome of an encounter
  private notable(won: boolean, finished: boolean): void { const d = this.store.data, r = this.current as RunState, b = book(d, r, this.def, this.sim.tally, won, this.sim.score, finished); for (const x of b.deeds) { this.screens.toast('deeds', tk(`ach.${x}`), t('ach.got')); this.audio.play('deed', { gain: 0.6, delay: 0.6 }); } for (const l of b.levels) { const u = unlockAt(l); this.screens.toast('flame', t('done.level', l), u ? t('done.unlock', tk(u)) : ''); } }
  private won(): void {
    const d = this.store.data, r = this.current as RunState, def = this.def, s = this.sim; this.hand = s.player.cur; wonEncounter(r, def, s.score, s.tally, s.time, d.regions); const over = encounterAt(r, d.regions) === null; this.notable(true, over); if (def.boss) this.sdk.happytime();
    if (r.mode === 'campaign') { this.sdk.completed(progress(r)); if (def.boss) d.regions = Math.max(d.regions, def.region + 1); if (over) { d.wins++; d.best.campaign = Math.max(d.best.campaign, r.score); d.best.campaignTime = d.best.campaignTime ? Math.min(d.best.campaignTime, r.time) : r.time; d.run = null; } }
    else if (r.mode === 'endless') { d.best.endless = Math.max(d.best.endless, r.step); }
    if (over && r.mode === 'daily') d.endless = null; if (over) this.store.now(); else this.save();
  }
  private lost(): void { const r = this.current as RunState, s = this.sim, d = this.store.data; r.deaths++; if (this.def.boss) r.bossDeaths++; if (r.mode === 'campaign') { r.time += s.time; } else { r.score += Math.round(s.score * 0.5); r.time += s.time; } addTally(r, s.tally); this.notable(false, false); if (r.mode === 'campaign') this.save(); else d.endless = null; this.store.now(); }
  private record(r: RunState): boolean { const b = this.store.data.best, day = r.day ?? ''; if (r.mode === 'daily') { if (r.score > (b.daily[day] ?? 0)) { b.daily[day] = r.score; this.store.now(); return true; } return false; } if (r.score > b.endlessScore) { b.endlessScore = r.score; this.store.now(); return true; } return false; }
  private tip(cause: string): string { return tk(`tip.${cause}`) || t('tip.general'); }
  private cause = '';
  private ended(): void {
    const r = this.current as RunState, over = r.mode === 'campaign' ? this.store.data.run === null : this.store.data.endless === null; this.input.live = false; this.input.unlock(); this.touchUi.show(false); this.hud.show(false); this.sdk.gameplay(false); this.audio.stopLoops();
    if (r.mode === 'daily' && over) { this.state = 'done'; this.screens.over(r, this.record(r), '', true); return; } if (r.mode === 'campaign' && this.def.boss) { this.state = 'done'; this.screens.done(this.def.region, r, over); return; } this.reward();
  }
  private died(): void { const r = this.current as RunState; this.input.live = false; this.input.unlock(); this.touchUi.show(false); this.hud.show(false); this.sdk.gameplay(false); this.state = 'dead'; if (r.mode === 'campaign') this.screens.dead(this.tip(this.cause)); else this.screens.over(r, this.record(r), this.tip(this.cause), false); }

  // ---- the loop
  private tick = (now: number): void => { requestAnimationFrame(this.tick); const cap = this.store.data.settings.cap; if (cap) { if (now < this.due - 1) return; this.due = Math.max(this.due + 1000 / cap, now - 1000 / cap); } this.gov.budget = Math.max(1000 / (cap || 60), this.pace > 24 ? this.pace : 0); const ms = now - this.lastT; this.count(now); this.lastT = now; if (this.stage.gfx.lost || this.state === 'load' || this.state === 'error' || document.visibilityState === 'hidden') return; this.advance(Math.min(0.1, Math.max(0, ms / 1000)), ms); };
  private due = 0; private shownAt = 0; private pictures = 0; private meter: HTMLElement | null = null;
  /** Optional counter in the corner, so that the effect of the graphics control can be seen. */
  private count(now: number): void { const on = this.store.data.settings.fps; if (!on) { this.meter?.remove(); this.meter = null; return; } this.pictures++; if (now - this.shownAt < 500) return; if (!this.meter) { this.meter = document.createElement('div'); this.meter.id = 'fps'; document.body.append(this.meter); } this.meter.textContent = `${Math.round((this.pictures * 1000) / (now - this.shownAt))} fps`; this.pictures = 0; this.shownAt = now; }
  /** One picture: as many fixed simulation steps as time has passed, then an interpolated view. */
  advance(dt: number, ms = dt * 1000): void {
    const s = this.sim, play = this.state === 'play'; this.frames++; let view = dt;
    if (play || this.state === 'title' || this.state === 'story') { const q = this.store.data.settings; this.gov.enabled = q.quality === 'auto'; this.gov.free = q.res >= 1; if (this.gov.frame(ms, this.stage.gfx)) this.lower(); }
    if (play) {
      if (!this.touch && !this.pilot && !this.input.locked) { this.lockT += dt; if (this.lockT > 0.45) { this.asleep(); } } else this.lockT = 0; const set = this.store.data.settings;
      if (this.freeze > 0) { this.freeze -= dt; view = dt * 0.08; } else this.acc += dt * this.speed; let n = 0; while (this.acc >= DT && n < 7 * this.speed) { this.acc -= DT; n++; if (this.touch) { this.touchUi.looking = Math.max(0, this.touchUi.looking - DT); this.aim.step(s, this.input.yaw, this.input.pitch, set.assist, set.autofire, this.touchUi.looking > 0, DT, (y, p) => { this.input.yaw += y; this.input.pitch += p; }); this.touchUi.slow = this.aim.slow; } let i = this.pilot ? this.pilot(s) : this.input.read(this.frameIn); if (this.touch && !this.pilot && this.aim.fire) i = Object.assign(this.frameIn, { fire: true }); s.step(i); this.steps++; this.drain(); const tip = this.coach.step(s, this.store.data.known, this.hud.quiet, DT); if (tip) this.hud.hint(tip); if (this.freeze > 0) break; } if (this.acc > DT) this.acc = Math.min(this.acc, DT); if (this.pilot) { this.input.yaw = s.player.yaw; this.input.pitch = s.player.pitch; }
      if (s.player.dead) { if (!this.booked) { this.booked = true; this.lost(); } this.endT += dt; if (this.endT > 1.15) this.died(); } else if (s.encounter.done) { if (!this.booked) { this.booked = true; this.won(); } this.endT += dt; if (this.def.boss === 'quench' && this.current?.mode === 'campaign') this.stage.day = Math.min(1, Math.max(0, (this.endT - 0.9) / 3.6)) ** 1.5; if (this.endT > (this.def.boss === 'quench' ? 6 : this.def.boss ? 4.2 : 2.4)) this.ended(); }
    } else if (this.state === 'wake' || this.state === 'pause') view = 0; else view = dt;
    const a = play ? Math.min(1, this.acc / DT) : 1, p = s.player; if (play && !this.pilot) { p.yaw = this.input.yaw; p.pitch = this.input.pitch; } if (this.state === 'story') this.story(dt); else this.camera(dt); this.stage.frame(s, a, view); if (play || this.state === 'wake') this.hud.frame(s, this.stage.cam, this.w, this.h, play ? dt : 0, this.current?.mode === 'campaign' ? null : (this.current?.score ?? 0), this.touch); if (play) this.cues.frame(s, dt); else if (this.state !== 'wake') this.audio.mood(0, false, true, false); this.audio.update(dt, p.p.x, p.p.y + 1.6, p.p.z, p.yaw, p.dead ? 0.7 : p.hp < p.maxHp * 0.25 ? 0.35 : this.state === 'pause' ? 0.55 : 0); if (this.touch) this.touchUi.state('flare', p.light < s.flareCost); this.touchUi.gone('swap', !p.slots[0] || !p.slots[1]);
  }
  private drain(): void { const s = this.sim; for (let k = 0; k < s.eventCount; k++) { const e = s.events[k]; if (!e) continue; this.stage.event(e, s); this.cues.event(e, s); this.hud.event(e, s); this.coach.did(this.store.data.known, e.k === 'flare' ? '' : e.k); if (e.k === 'kill' && !s.encounter.done) this.freeze = Math.max(this.freeze, e.s === 'moth' ? 0.012 : e.b > 3 ? 0.13 : 0.036); if (e.k === 'fire' && e.s !== 'spark' && !this.store.data.fired.includes(e.s)) this.store.data.fired.push(e.s); if (e.k === 'fire' && e.s === 'scattercoal') this.freeze = Math.max(this.freeze, 0.014); if (e.k === 'hurt') { this.cause = e.s; this.freeze = Math.max(this.freeze, 0.03); } } s.eventCount = 0; }
  /** Title view and the flight from there into the player's eyes. */
  private camera(dt: number): void {
    const S = this.stage, p = this.sim.player; if (this.state === 'play' && this.glide < 1) this.glide = Math.min(1, this.glide + dt / 0.75); const show = this.state === 'title' || (this.state === 'play' && this.glide < 1); if (!show) { if (this.state === 'play' || this.state === 'load') S.glimpse = null; return; } this.idle += dt; const look = S.level?.look.sun ?? [0, 0.1, -1], a = Math.atan2(look[0], look[2]) + (this.w > this.h ? 0.3 : 0) + Math.sin(this.idle * 0.09) * 0.06, up = 1.5 + Math.sin(this.idle * 0.21) * 0.1, k = this.state === 'title' ? 0 : this.glide * this.glide * (3 - 2 * this.glide); const V = this.level?.view, bx = V ? V[0] : p.p.x, by = V ? V[1] : p.p.y + up, bz = V ? V[2] : p.p.z, ey = p.p.y + 1.58, dy = 0.06, fx = -Math.sin(p.yaw) * Math.cos(p.pitch), fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
    const g = S.glimpse ?? { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, fov: 60 }; g.x = bx + (p.p.x - bx) * k; g.y = by + (ey - by) * k; g.z = bz + (p.p.z - bz) * k; g.dx = Math.sin(a) + (fx - Math.sin(a)) * k; g.dy = dy + (Math.sin(p.pitch) - dy) * k; g.dz = Math.cos(a) + (fz - Math.cos(a)) * k; g.fov = 58 + (S.opt.fov - 58) * k; S.glimpse = g; if (k >= 1) S.glimpse = null;
  }
  /** For tests and tools only. */
  async qaOpen(r: RunState): Promise<void> { this.current = r; await this.travel(); }
}
