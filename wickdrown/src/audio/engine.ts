import { clamp, damp, sat } from '../core/math.ts';
import { resample, SR } from './dsp.ts';
import { impulse, SOUNDS } from './sounds.ts';
import { LAYERS } from './music.ts';
import type { Layer } from './music.ts';
import type { Job } from './worker.ts';

interface Voice { src: AudioBufferSourceNode; gain: GainNode; end: number; pri: number; stop: () => void }
export interface PlayOpt { x?: number; y?: number; z?: number; gain?: number; rate?: number; pri?: number; range?: number; wet?: number; delay?: number }
/** Size and brightness of the space each region has. */
const SPACE = [{ s: 1.5, b: 0.5, w: 0.2 }, { s: 3.6, b: 0.62, w: 0.46 }, { s: 1.0, b: 0.34, w: 0.2 }, { s: 2.2, b: 0.72, w: 0.26 }];
const MAX_VOICES = 36;

export class AudioEngine {
  ctx: AudioContext | null = null; private master!: GainNode; private sfx!: GainNode; private mus!: GainNode; private amb!: GainNode; private duck!: GainNode; private rev!: ConvolverNode; private revIn!: GainNode; private dull!: BiquadFilterNode; private limiter!: DynamicsCompressorNode; analyser: AnalyserNode | null = null;
  private bufs = new Map<string, AudioBuffer[]>(); private voices: Voice[] = []; private last = new Map<string, number>(); private seq = new Map<string, number>(); private worker: Worker | null = null; private jobs = new Map<number, { j: Job; ok: (d: Float32Array) => void }>(); private nextJob = 1; private started = false;
  private lx = 0; private ly = 0; private lz = 0; private yaw = 0; private region = -1; private music: { layer: Layer; g: GainNode; src: AudioBufferSourceNode[]; v: number }[] = []; private musicRegion = -1; private ambNow: { g: GainNode; src: AudioBufferSourceNode } | null = null; private loops = new Map<string, { src: AudioBufferSourceNode; g: GainNode; p: PannerNode | null; f: BiquadFilterNode | null }>(); private vol = { master: 0.8, music: 0.7, sfx: 0.9 }; private muted = false; private hidden = false; private want = { tension: 0, boss: false, calm: true, low: false }; private musicWait = 0;
  /** What is heard as text, for players who switch captions on. */
  onCue: (name: string, x: number, z: number) => void = () => undefined;

  /** Must run inside a click, tap or key press; later calls wake the context again. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => undefined); return; }
    try { const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) return; const c = new C({ latencyHint: 'interactive' }); this.ctx = c;
      this.limiter = c.createDynamicsCompressor(); this.limiter.threshold.value = -7; this.limiter.knee.value = 5; this.limiter.ratio.value = 18; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.16; this.master = c.createGain(); this.dull = c.createBiquadFilter(); this.dull.type = 'lowpass'; this.dull.frequency.value = 20000; this.duck = c.createGain(); this.sfx = c.createGain(); this.mus = c.createGain(); this.amb = c.createGain(); this.rev = c.createConvolver(); this.revIn = c.createGain(); this.analyser = c.createAnalyser(); this.analyser.fftSize = 2048;
      this.sfx.connect(this.dull); this.revIn.connect(this.rev); this.rev.connect(this.sfx); this.amb.connect(this.duck); this.mus.connect(this.duck); this.duck.connect(this.dull); this.dull.connect(this.limiter); this.limiter.connect(this.master); this.master.connect(c.destination); this.master.connect(this.analyser); this.applyVolume(0); if (this.region >= 0) { const r = this.region; this.region = -1; this.setRegion(r); }
      void c.resume().catch(() => undefined); c.onstatechange = () => { if ((c.state as string) === 'interrupted') this.hidden = false; };
    } catch { this.ctx = null; }
  }
  setVolume(master: number, music: number, sfx: number): void { this.vol = { master, music, sfx }; this.applyVolume(0.05); }
  get silent(): boolean { return this.muted; }
  setMuted(m: boolean): void { this.muted = m; this.applyVolume(0.02); }
  private applyVolume(t: number): void { const c = this.ctx; if (!c) return; const set = (p: AudioParam, v: number): void => { p.cancelScheduledValues(c.currentTime); if (t) p.setTargetAtTime(v, c.currentTime, t); else p.value = v; }; set(this.master.gain, this.muted ? 0 : this.vol.master ** 1.6 * 1.15); set(this.mus.gain, this.vol.music ** 1.6 * 0.62); set(this.sfx.gain, this.vol.sfx ** 1.6); set(this.amb.gain, this.vol.sfx ** 1.6 * 0.5); }
  /** The page went to the background or came back. */
  setHidden(h: boolean): void { this.hidden = h; const c = this.ctx; if (!c) return; if (h) void c.suspend().catch(() => undefined); else void c.resume().catch(() => undefined); }

  // ---- building the sounds, off the main thread where possible
  private run(j: Job, first = false): Promise<Float32Array> { return new Promise((ok) => { this.jobs.set(j.id, { j, ok }); if (this.worker) this.worker.postMessage(j); else void this.inline(first); }); }
  private busy = false;
  private async inline(first: boolean): Promise<void> { void first; if (this.busy) return; this.busy = true; const { make } = await import('./worker.ts'); while (this.jobs.size) { const [id, q] = this.jobs.entries().next().value as [number, { j: Job; ok: (d: Float32Array) => void }]; this.jobs.delete(id); q.ok(make(q.j)); await new Promise((r) => { setTimeout(r, 4); }); } this.busy = false; }
  private startWorker(): void { if (this.started) return; this.started = true; try { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<{ id: number; d: Float32Array }>) => { const q = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); q?.ok(e.data.d); }; w.onerror = () => { this.worker = null; if (this.jobs.size) void this.inline(true); }; this.worker = w; } catch { this.worker = null; } }
  private wrap(d: Float32Array): AudioBuffer { const C = this.ctx, b = C ? C.createBuffer(1, d.length, SR) : new AudioBuffer({ length: d.length, sampleRate: SR, numberOfChannels: 1 }); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; }
  /** Renders the effects; resolves when those of the first minutes are ready. */
  async load(): Promise<void> { this.startWorker(); const one = (late: boolean): Promise<unknown>[] => Object.entries(SOUNDS).filter(([, s]) => (s.late ?? false) === late).flatMap(([name, s]) => { const list: AudioBuffer[] = []; this.bufs.set(name, list); return Array.from({ length: s.n }, (_v, v) => this.run({ id: this.nextJob++, kind: 'sfx', name, v }).then((d) => { list.push(this.wrap(d)); })); }); const a = Promise.all(one(false)); const b = one(true); await a; void Promise.all(b); }
  get loaded(): number { let n = 0; for (const l of this.bufs.values()) n += l.length; return n; }

  // ---- places
  setRegion(r: number): void {
    if (r === this.region) return; this.region = r; const c = this.ctx; if (!c) return; const s = SPACE[r] ?? SPACE[0]; if (!s) return; const ir = impulse(s.s, s.b, 31 + r).map((d) => resample(d, c.sampleRate)) as [Float32Array, Float32Array], b = c.createBuffer(2, ir[0].length, c.sampleRate); b.copyToChannel(ir[0] as Float32Array<ArrayBuffer>, 0); b.copyToChannel(ir[1] as Float32Array<ArrayBuffer>, 1); this.rev.disconnect(); this.rev = c.createConvolver(); this.rev.normalize = false; this.rev.buffer = b; this.revIn.disconnect(); this.revIn.connect(this.rev); this.rev.connect(this.sfx); this.revIn.gain.value = 0.9;
    void this.run({ id: this.nextJob++, kind: 'amb', region: r }).then((d) => { if (this.region !== r || !this.ctx) return; const g = c.createGain(), src = c.createBufferSource(); src.buffer = this.wrap(d); src.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, c.currentTime, 1.2); src.connect(g); g.connect(this.amb); src.start(); const o = this.ambNow; this.ambNow = { g, src }; if (o) { o.g.gain.setTargetAtTime(0, c.currentTime, 0.8); o.src.stop(c.currentTime + 4); } });
    void this.startMusic(r);
  }
  private async startMusic(r: number): Promise<void> {
    const c = this.ctx; if (!c || this.musicRegion === r) return; this.musicRegion = r; const old = this.music; this.music = []; for (const m of old) { m.g.gain.cancelScheduledValues(c.currentTime); m.g.gain.setTargetAtTime(0, c.currentTime, 0.9); for (const s of m.src) s.stop(c.currentTime + 5); }
    const parts: { layer: Layer; side?: 0 | 1 }[] = [{ layer: 'bed', side: 0 }, { layer: 'bed', side: 1 }, ...LAYERS.slice(1).map((layer) => ({ layer }))]; const bufs = await Promise.all(parts.map(async (p) => this.wrap(await this.run({ id: this.nextJob++, kind: 'music', region: r, ...p })))); if (this.musicRegion !== r || !this.ctx) return;
    const t0 = c.currentTime + 0.15; for (const layer of LAYERS) { const g = c.createGain(); g.gain.value = 0; g.connect(this.mus); const m = { layer, g, src: [] as AudioBufferSourceNode[], v: 0 }; parts.forEach((p, i) => { if (p.layer !== layer) return; const s = c.createBufferSource(); s.buffer = bufs[i] as AudioBuffer; s.loop = true; if (p.side !== undefined && c.createStereoPanner) { const pan = c.createStereoPanner(); pan.pan.value = p.side ? 0.55 : -0.55; s.connect(pan); pan.connect(g); } else s.connect(g); s.start(t0); m.src.push(s); }); this.music.push(m); }
  }
  /** The mix follows the danger: calm bed and theme, then pulse, drums and brass. */
  mood(tension: number, boss: boolean, calm: boolean, low: boolean): void { this.want.tension = tension; this.want.boss = boss; this.want.calm = calm; this.want.low = low; }

  // ---- per frame
  update(dt: number, x: number, y: number, z: number, yaw: number, dull: number): void {
    const c = this.ctx; if (!c) return; this.lx = x; this.ly = y; this.lz = z; this.yaw = yaw; const l = c.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw); if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; } else { l.setPosition(x, y, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
    this.dull.frequency.setTargetAtTime(20000 * (1 - dull) ** 2 + 420, c.currentTime, 0.08); const now = c.currentTime; for (let i = this.voices.length - 1; i >= 0; i--) if ((this.voices[i] as Voice).end < now) this.voices.splice(i, 1);
    this.musicWait -= dt; if (this.musicWait > 0) return; this.musicWait = 0.12; const w = this.want, T = w.boss ? Math.max(0.55, w.tension) : w.tension; for (const m of this.music) { const v = m.layer === 'bed' ? 0.9 - 0.3 * sat(T) : m.layer === 'theme' ? (w.calm ? 0.75 : w.boss ? 0.6 : 0.35 * (1 - sat(T * 1.6))) : w.calm ? 0 : m.layer === 'pulse' ? sat((T - 0.12) * 3.2) * 0.85 : m.layer === 'drums' ? sat((T - 0.36) * 3.4) * 0.9 : Math.max(w.low ? 0.6 : 0, sat((T - 0.66) * 3.6)) * 0.75; m.v += (v - m.v) * damp(v > m.v ? 1.5 : 0.5, 0.12); m.g.gain.setTargetAtTime(m.v, now, 0.1); }
  }
  /** Lowers music and air for a moment so that a warning is heard. */
  dip(depth: number, sec: number): void { const c = this.ctx; if (!c) return; const g = this.duck.gain, t = c.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - depth, t, 0.025); g.setTargetAtTime(1, t + sec, 0.3); }

  play(name: string, o: PlayOpt = {}): void {
    const c = this.ctx, list = this.bufs.get(name); if (!c || c.state !== 'running' || !list?.length || this.muted) return; const now = c.currentTime, pos = o.x !== undefined, pri = o.pri ?? 1; if (now - (this.last.get(name) ?? -9) < 0.028) return; let d = 0; const range = o.range ?? 34; if (pos) { d = Math.hypot((o.x ?? 0) - this.lx, (o.y ?? this.ly) - this.ly, (o.z ?? 0) - this.lz); if (d > range * 1.7) return; } this.last.set(name, now);
    if (this.voices.length >= MAX_VOICES) { let k = -1, m = pri; this.voices.forEach((v, i) => { if (v.pri < m) { m = v.pri; k = i; } }); if (k < 0) return; const v = this.voices.splice(k, 1)[0]; v?.stop(); }
    // Never the same variation twice in a row.
    let i = this.seq.get(name) ?? Math.floor(Math.random() * list.length); i = (i + 1 + (list.length > 2 ? Math.floor(Math.random() * (list.length - 1)) : 0)) % list.length; this.seq.set(name, i); this.start(list[i] as AudioBuffer, name, o, pos, d, range, pri);
  }
  /** One exact variation, for sounds that form a tune. */
  note(name: string, v: number, o: PlayOpt = {}): void { const l = this.bufs.get(name), c = this.ctx; if (!c || c.state !== 'running' || !l?.length || this.muted) return; this.start(l[v % l.length] as AudioBuffer, name, o, o.x !== undefined, 0, 30, 1); }
  private start(b: AudioBuffer, _name: string, o: PlayOpt, pos: boolean, d: number, range: number, pri: number): void {
    const c = this.ctx as AudioContext, src = c.createBufferSource(), g = c.createGain(), at = c.currentTime + (o.delay ?? 0); src.buffer = b; src.playbackRate.value = (o.rate ?? 1) * (0.965 + Math.random() * 0.07); g.gain.value = o.gain ?? 1; src.connect(g); let out: AudioNode = g; const nodes: AudioNode[] = [src, g];
    if (pos) { const near = clamp(1 - d / (range * 1.7), 0, 1), f = c.createBiquadFilter(); f.type = 'lowpass'; const back = Math.cos(Math.atan2(-((o.x ?? 0) - this.lx), -((o.z ?? 0) - this.lz)) - this.yaw); f.frequency.value = 900 + 17000 * near ** 2.2 * (back < 0 ? 0.62 : 1); const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 4.5; p.maxDistance = range * 1.7; p.rolloffFactor = 1.05; if (p.positionX) { p.positionX.value = o.x ?? 0; p.positionY.value = o.y ?? this.ly; p.positionZ.value = o.z ?? 0; } else p.setPosition(o.x ?? 0, o.y ?? this.ly, o.z ?? 0); g.connect(f); f.connect(p); out = p; nodes.push(f, p); }
    out.connect(this.sfx); const wet = (o.wet ?? 1) * (SPACE[Math.max(0, this.region)]?.w ?? 0.2) * (pos ? 0.7 + sat(d / 25) : 0.45); if (wet > 0.02) { const s = c.createGain(); s.gain.value = wet * 0.55; (pos ? (nodes[2] as AudioNode) : g).connect(s); s.connect(this.revIn); nodes.push(s); }
    src.start(at); const v: Voice = { src, gain: g, end: at + b.duration / src.playbackRate.value, pri, stop: () => { try { g.gain.setTargetAtTime(0, c.currentTime, 0.01); src.stop(c.currentTime + 0.05); } catch { /* already over */ } } }; src.onended = () => { for (const n of nodes) n.disconnect(); }; this.voices.push(v);
  }
  /** Sounds that last: beam, charging, song, chase, the wisp. Gain 0 ends them. */
  loop(key: string, name: string, gain: number, rate = 1, x?: number, y?: number, z?: number): void {
    const c = this.ctx; let l = this.loops.get(key); if (!c) return; if (gain <= 0.001) { if (l) { l.g.gain.setTargetAtTime(0, c.currentTime, 0.06); const q = l; l.src.stop(c.currentTime + 0.5); l.src.onended = () => { q.src.disconnect(); q.g.disconnect(); q.p?.disconnect(); q.f?.disconnect(); }; this.loops.delete(key); } return; }
    if (!l) { const b = this.bufs.get(name)?.[0]; if (!b || c.state !== 'running') return; const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = SOUNDS[name]?.loop ?? false; g.gain.value = 0; src.connect(g); let p: PannerNode | null = null, f: BiquadFilterNode | null = null; if (x !== undefined) { p = c.createPanner(); p.panningModel = 'equalpower'; p.refDistance = 5; p.rolloffFactor = 1; f = c.createBiquadFilter(); f.type = 'lowpass'; g.connect(f); f.connect(p); p.connect(this.sfx); } else g.connect(this.sfx); src.start(); l = { src, g, p, f }; this.loops.set(key, l); src.onended = () => { if (this.loops.get(key)?.src === src) this.loops.delete(key); }; }
    l.g.gain.setTargetAtTime(gain, c.currentTime, 0.05); l.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.05); if (l.p && x !== undefined) { if (l.p.positionX) { l.p.positionX.value = x; l.p.positionY.value = y ?? 0; l.p.positionZ.value = z ?? 0; } else l.p.setPosition(x, y ?? 0, z ?? 0); const d = Math.hypot(x - this.lx, (z ?? 0) - this.lz); if (l.f) l.f.frequency.value = 700 + 15000 * clamp(1 - d / 45, 0, 1) ** 2; }
  }
  stopLoops(): void { for (const k of [...this.loops.keys()]) this.loop(k, '', 0); }
  get voiceCount(): number { return this.voices.length; }
}
