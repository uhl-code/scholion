/** Everything that touches the CrazyGames SDK v3. Nothing in here throws, and the game runs the same without it. */
interface RawSdk {
  init(): Promise<void>; environment: string; isOfflineMode?: boolean;
  game: { loadingStart(): void; loadingStop(): void; gameplayStart(): void; gameplayStop(): void; happytime(): void; settings?: { muteAudio?: boolean; disableChat?: boolean }; addSettingsChangeListener?(f: (s: { muteAudio?: boolean }) => void): void; reportGameCompletedPercentage?(p: number): void; setGameContext?(c: Record<string, unknown> | null): void };
  user: { systemInfo?: { locale?: string; countryCode?: string; device?: { type?: string }; applicationType?: string } };
  data: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  ad: { requestAd(type: 'midgame' | 'rewarded', cb: { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void }): void };
}
declare global { interface Window { CrazyGames?: { SDK?: RawSdk } } }

/** Ads stay off for the Basic Launch; the adapter is ready for later. */
export const ADS_ENABLED = false;
export type Device = 'desktop' | 'mobile' | 'tablet';

export class Sdk {
  private raw: RawSdk | null = null; private playing = false; private loading = false; private subs: ((m: boolean) => void)[] = []; private late: (() => void)[] = []; private ctx = ''; private pct = -1;
  /** True while the page wants silence. */
  muted = false;
  private safe<T>(f: (s: RawSdk) => T, fallback: T): T { if (!this.raw) return fallback; try { return f(this.raw); } catch { return fallback; } }
  get active(): boolean { return this.raw !== null; }
  /** Loads the script and waits at most `wait` ms; if the platform answers later, `onLate` listeners hear about it. */
  async start(wait = 3500): Promise<void> {
    const boot = this.boot(); let done = false; void boot.then(() => { if (done) for (const f of this.late) f(); }); await Promise.race([boot, new Promise<void>((r) => { setTimeout(r, wait); })]); done = true;
  }
  onLate(f: () => void): void { this.late.push(f); }
  private async boot(): Promise<void> {
    try {
      if (!window.CrazyGames?.SDK) await new Promise<void>((ok, no) => { const s = document.querySelector<HTMLScriptElement>('script[data-sdk]'); /* index.html loads it, in parallel with the game */ if (!s || s.dataset['sdk'] === 'failed') { no(new Error('sdk')); return; } s.addEventListener('load', () => { ok(); }); s.addEventListener('error', () => { no(new Error('sdk')); }); });
      const s = window.CrazyGames?.SDK; if (!s) return; await s.init(); if (s.environment !== 'crazygames' && s.environment !== 'local') return; this.raw = s;
      if (this.loading) this.safe((q) => { q.game.loadingStart(); }, undefined); if (this.playing) this.safe((q) => { q.game.gameplayStart(); }, undefined);
      this.setMute(this.safe((q) => q.game.settings?.muteAudio === true, false)); this.safe((q) => q.game.addSettingsChangeListener?.((n) => { this.setMute(n.muteAudio === true); }), undefined);
    } catch { this.raw = null; }
  }
  private setMute(m: boolean): void { if (m === this.muted) return; this.muted = m; for (const f of this.subs) f(m); }
  onMute(f: (m: boolean) => void): void { this.subs.push(f); }
  loadingStart(): void { if (this.loading) return; this.loading = true; this.safe((s) => { s.game.loadingStart(); }, undefined); }
  loadingStop(): void { if (!this.loading) return; this.loading = false; this.safe((s) => { s.game.loadingStop(); }, undefined); }
  /** Never fires twice in a row, whatever the game does. */
  gameplay(on: boolean): void { if (on === this.playing) return; this.playing = on; this.safe((s) => { if (on) s.game.gameplayStart(); else s.game.gameplayStop(); }, undefined); }
  happytime(): void { this.safe((s) => { s.game.happytime(); }, undefined); }
  completed(p: number): void { const v = Math.max(0, Math.min(100, Math.round(p))); if (v <= this.pct) return; this.pct = v; this.safe((s) => { s.game.reportGameCompletedPercentage?.(v); }, undefined); }
  context(c: Record<string, string | number> | null): void { const k = JSON.stringify(c); if (k === this.ctx) return; this.ctx = k; this.safe((s) => { s.game.setGameContext?.(c); }, undefined); }
  locale(): string | null { return this.safe((s) => s.user.systemInfo?.locale ?? null, null); }
  /** On CrazyGames itself. The local test mode of the SDK only guesses the device from the browser's name and takes an iPad for a computer. */
  get official(): boolean { return this.safe((s) => s.environment === 'crazygames', false); }
  device(): Device {
    const d = this.official ? this.safe((s) => s.user.systemInfo?.device?.type, undefined) : undefined; if (d === 'desktop' || d === 'mobile' || d === 'tablet') return d;
    // Without the platform: a device whose main pointer is a finger. Many phones report a fine pointer as well (a pen, or a mistake of the maker), so that says nothing.
    if ((typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && /Mobi|iPhone|iPad/.test(navigator.userAgent))) return Math.min(screen.width, screen.height) > 700 ? 'tablet' : 'mobile'; return 'desktop';
  }
  getItem(k: string): string | null { if (this.raw) { try { return this.raw.data.getItem(k); } catch { /* the Data Module can be switched off; use the browser's storage then */ } } try { return localStorage.getItem(k); } catch { return null; } }
  setItem(k: string, v: string): void { if (this.raw) { try { this.raw.data.setItem(k, v); return; } catch { /* as above */ } } try { localStorage.setItem(k, v); } catch { /* private window without storage: progress lasts for this visit */ } }
  /** Resolves when the ad is over or never came. The caller mutes and pauses. */
  ad(type: 'midgame' | 'rewarded', begin: () => void): Promise<boolean> { if (!ADS_ENABLED || !this.raw) return Promise.resolve(false); return new Promise((r) => { try { this.raw?.ad.requestAd(type, { adStarted: begin, adFinished: () => { r(true); }, adError: () => { r(false); } }); } catch { r(false); } }); }
}
