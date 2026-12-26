import { LEVELS } from '../render/levels.ts';
import type { Preset } from '../render/levels.ts';
import { UPGRADES } from '../sim/data.ts';
import type { Difficulty, WeaponId } from '../sim/data.ts';
import { getLang, num, t, tk } from '../app/i18n.ts';
import type { Key } from '../app/i18n.ts';
import { label, RESERVED } from '../app/input.ts';
import { DEEDS, levelSpan, unlockAt } from '../app/meta.ts';
import type { Deed } from '../app/meta.ts';
import type { RunState } from '../app/run.ts';
import { ACTIONS, defaultSettings, DEFAULT_BUTTONS, DEFAULT_KEYS } from '../app/save.ts';
import type { Action, SaveData, Settings } from '../app/save.ts';
import { el } from './hud.ts';
import { glyph } from './glyph.ts';
import { icon } from './icons.ts';

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (a: string, ic: string, text: string, o: { main?: boolean; sub?: string; off?: boolean; v?: string } = {}): string => `<button class="btn${o.main ? ' main' : ''}" data-a="${a}"${o.v ? ` data-v="${o.v}"` : ''}${o.off ? ' aria-disabled="true"' : ''}>${icon(ic)}<span>${text}${o.sub ? `<small>${o.sub}</small>` : ''}</span></button>`;
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Values that differ per rank are worked into the text. */
export function upText(id: string, rank: number): string { const n = id === 'emberhalo' ? 1 + rank : id === 'stormwick' ? (rank > 1 ? 4 : 6) : id === 'tamemoth' ? (rank > 1 ? 2 : 3) : ''; return tk(`up.${id}.d`, n); }

export interface Host { act(a: string, v: string): void; data(): SaveData; run(): RunState | null; touch: boolean; muted(): boolean; sound(n: string): void; changed(k: keyof Settings): void; /** The graphics level in use, also when it was chosen automatically. */ power(): Preset }
type View = { name: string; draw: () => HTMLElement };
export class Screens {
  private at: HTMLElement; private host: Host; private stack: View | null = null; private node: HTMLElement | null = null; private tab = 'play'; helpTab = 'ctl'; private note = ''; capture: { a: Action; i: 0 | 1 } | null = null; private toastBox: HTMLElement; private black: HTMLElement;
  constructor(at: HTMLElement, host: Host) {
    this.at = at; this.host = host; this.toastBox = el('<div id="toast"></div>'); this.black = el('<div id="black"></div>'); at.append(this.black, this.toastBox);
    at.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b || !this.node?.contains(b)) return; if (b.getAttribute('aria-disabled') === 'true') { host.sound('deny'); return; } host.sound('uiClick'); this.handle(b.dataset['a'] ?? '', b.dataset['v'] ?? ''); });
    at.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && (e.target as HTMLElement).closest('.btn, .card') && !(e.target as HTMLElement).closest('.btn, .card')?.contains(e.relatedTarget as Node | null)) host.sound('uiHover'); }); at.addEventListener('input', (e) => { this.slide(e.target as HTMLInputElement); });
    window.addEventListener('keydown', (e) => { this.key(e); });
  }
  get name(): string { return this.stack?.name ?? ''; }
  private put(name: string, draw: () => HTMLElement): void { this.stack = { name, draw }; this.redraw(true); }
  redraw(fresh = false): void { if (!this.stack) return; const old = this.node, sc = old?.querySelector('.scroll')?.scrollTop ?? 0; const n = this.stack.draw(); n.classList.add('screen'); if (!fresh) n.style.animation = 'none'; if (old) old.replaceWith(n); else this.at.insertBefore(n, this.toastBox); this.node = n; const q = n.querySelector('.scroll'); if (q && !fresh) q.scrollTop = sc; for (const r of n.querySelectorAll<HTMLInputElement>('input[type=range]')) this.paint(r); }
  clear(): void { this.node?.remove(); this.node = null; this.stack = null; this.capture = null; }
  fade(on: boolean): void { this.black.classList.toggle('on', on); }
  toast(ic: string, head: string, body: string): void { const d = el(`<div>${icon(ic)}<span><b>${esc(head)}</b>${esc(body)}</span></div>`); this.toastBox.append(d); window.setTimeout(() => { d.remove(); }, 5000); }
  private key(e: KeyboardEvent): void {
    if (!this.node || this.capture || e.repeat && e.code === 'Enter') return; if (e.ctrlKey || e.metaKey || e.altKey) return; const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (n) { const c = this.node.querySelectorAll<HTMLElement>('.card')[Number(n[1]) - 1]; if (c) { c.click(); return; } }
    if ((e.target as HTMLElement).tagName === 'INPUT') return; if (e.code === 'Enter' || e.code === 'Space') { if (document.activeElement && this.node.contains(document.activeElement) && document.activeElement !== this.node) return; const m = this.node.querySelector<HTMLElement>('.btn.main, [data-main]'); if (m) { e.preventDefault(); m.click(); } return; }
    const back = e.code === 'ArrowUp' || e.code === 'ArrowLeft', fwd = e.code === 'ArrowDown' || e.code === 'ArrowRight'; if (back || fwd) { const l = [...this.node.querySelectorAll<HTMLElement>('button:not([aria-disabled=true])')]; if (!l.length) return; e.preventDefault(); let i = l.indexOf(document.activeElement as HTMLElement); i = i < 0 ? (fwd ? 0 : l.length - 1) : (i + (fwd ? 1 : -1) + l.length) % l.length; l[i]?.focus(); }
  }
  private handle(a: string, v: string): void {
    const s = this.host.data().settings;
    if (a === 'helptab') { this.helpTab = v; this.redraw(true); return; }
    if (a === 'tab') { this.tab = v; this.note = ''; this.redraw(); return; }
    if (a === 'set') { const [k, x] = v.split('=') as [keyof Settings, string]; (s as unknown as Record<string, unknown>)[k] = x === 'true' ? true : x === 'false' ? false : k === 'cap' ? Number(x) : x; this.host.changed(k); this.redraw(); return; }
    if (a === 'bind') { const [q, i] = v.split(':') as [Action, string]; this.capture = { a: q, i: Number(i) as 0 | 1 }; this.note = t('set.press'); this.redraw(); this.host.act('capture', v); return; }
    if (a === 'resetkeys') { s.keys = structuredClone(DEFAULT_KEYS); this.note = ''; this.host.changed('keys'); this.redraw(); return; } if (a === 'resetbuttons') { s.buttons = structuredClone(DEFAULT_BUTTONS); this.host.changed('buttons'); return; }
    this.host.act(a, v);
  }
  /** Called with the pressed key while a binding waits. */
  bound(code: string): void {
    const c = this.capture; if (!c) return; const s = this.host.data().settings; if (code === 'Escape') { this.capture = null; this.note = ''; this.redraw(); return; } if (RESERVED.test(code)) { this.note = t('set.reserved'); this.redraw(); return; } const other = ACTIONS.find((a) => s.keys[a].includes(code) && a !== c.a); if (other) { this.note = t('set.taken', t(`act.${other}` as Key)); this.redraw(); return; }
    const k = s.keys[c.a]; if (k[1 - c.i] === code) k[1 - c.i] = ''; k[c.i] = code; if (!k[0]) { k[0] = k[1]; k[1] = ''; } this.capture = null; this.note = ''; this.host.changed('keys'); this.redraw();
  }
  private paint(r: HTMLInputElement): void { r.style.setProperty('--v', `${((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100}%`); }
  private slide(r: HTMLInputElement): void { const k = r.dataset['k'] as keyof Settings | undefined; if (!k) return; (this.host.data().settings as unknown as Record<string, unknown>)[k] = Number(r.value); this.paint(r); const b = r.parentElement?.querySelector('b'); if (b) b.textContent = this.fmt(k, Number(r.value)); this.host.changed(k); }
  private fmt(k: string, v: number): string { return k === 'fov' ? `${Math.round(v)}\u00b0` : `${Math.round(v * 100)} %`; }

  // ---- the screens
  boot(): void { this.put('boot', () => el(`<div id="load"><p>${t('title.loading')}</p><div class="bar"><i class="f" style="transform:scaleX(0)"></i></div></div>`)); }
  progress(v: number): void { const f = this.node?.querySelector<HTMLElement>('.f'); if (this.name === 'boot' && f) f.style.transform = `scaleX(${v})`; }
  title(first: boolean, where: string): void {
    if (first) { this.put('title', () => el(`<div id="title" class="first" data-a="start" data-main><div class="veilish"></div><h1 class="logo">Wickdrown</h1><div><p class="tapline">${icon('flame')}<span>${t(this.host.touch ? 'title.startTouch' : 'title.start')}</span></p></div></div>`)); return; }
    this.put('title', () => {
      const d = this.host.data(), k = levelSpan(d.xp), next = k.to ? unlockAt(k.level + 1) : null, open = d.regions >= 1, side = d.endless; const day = new Date().toISOString().slice(0, 10), db = d.best.daily[day];
      return el(`<div id="title"><div class="veilish"></div><h1 class="logo">Wickdrown</h1><div class="menu">${d.run ? btn('start', 'flame', t('title.continue'), { main: true, sub: where }) : btn('new', 'flame', t('title.new'), { main: true })}${d.run ? btn('asknew', 'restart', t('title.new')) : ''}${btn('endless', open ? 'endless' : 'lock', t('title.endless'), { off: !open, sub: !open ? t('title.lockedEndless') : side?.mode === 'endless' ? `${t('title.continue')}: ${t('hud.wave', side.step + 1)}` : d.best.endlessScore ? t('title.best', num(d.best.endlessScore)) : t('title.none') })}${btn('daily', 'daily', t('title.daily'), { sub: side?.mode === 'daily' && side.day === day ? `${t('title.continue')}: ${t('hud.wave', side.step + 1)}` : db ? t('title.best', num(db)) : t('title.dailyInfo') })}</div>
<div class="foot"><div class="kindle"><b>${t('title.kindling', k.level)}</b><div class="bar"><i class="f" style="transform:scaleX(${k.to ? (d.xp - k.from) / (k.to - k.from) : 1})"></i></div><small>${next ? t('title.next', tk(next)) : t('title.allUnlocked')}</small></div><div class="corner">${btn('help', 'help', t('title.help'))}${btn('deeds', 'deeds', t('title.deeds'))}${btn('settings', 'gear', t('title.settings'))}</div></div></div>`);
    });
  }
  confirmNew(): void { this.put('confirm', () => el(`<div class="veil"><div class="mid"><h2 class="head">${t('title.new')}</h2><p class="lead">${t('title.overwrite')}</p>${btn('title', 'back', t('title.back'), { main: true })}${btn('new', 'restart', t('title.overwriteYes'))}</div></div>`)); }
  private chips(up: Record<string, number>): string { const l = Object.entries(up).filter(([, n]) => n > 0); return l.length ? `<div class="chips">${l.map(([id, n]) => `<span class="chip" title="${esc(upText(id, n))}">${icon(id)}<b>${tk(`up.${id}`)}</b>${n > 1 ? ` ${'I'.repeat(n)}` : ''}</span>`).join('')}</div>` : `<p>${t('pause.nothing')}</p>`; }
  pause(): void { this.put('pause', () => el(`<div class="veil"><h2 class="head">${t('pause.title')}</h2><div class="split"><div>${btn('resume', 'play', t('pause.resume'), { main: true })}<br>${btn('restart', 'restart', t('pause.restart'))}<br>${btn('help', 'help', t('title.help'))}<br>${btn('settings', 'gear', t('title.settings'))}<br>${btn('menu', 'home', t('pause.menu'))}</div><div class="scroll"><p style="font-size:1.25em;margin-bottom:.5em">${t('pause.upgrades')}</p>${this.chips(this.host.run()?.up ?? {})}</div></div></div>`)); }
  wake(): void { this.put('wake', () => el(`<div id="wake" data-a="resume" data-main><p class="tapline">${icon('flame')}<span>${t(this.host.touch ? 'pause.resume' : 'pause.click')}</span></p></div>`)); }
  upgrades(ids: string[], first: boolean, rerolls: number): void {
    this.put('reward', () => { const up = this.host.run()?.up ?? {}; return el(`<div id="reward" class="veil all"><h2 class="head">${t(first ? 'reward.start' : 'reward.upgrade')}</h2><div class="cards">${ids.map((id, i) => { const u = UPGRADES.find((q) => q.id === id), have = up[id] ?? 0, max = u?.max ?? 1; return `<button class="card${u?.play ? ' play' : ''}" style="--i:${i}" data-a="take" data-v="${id}">${this.host.touch ? '' : `<kbd>${i + 1}</kbd>`}${icon(id)}<h3>${tk(`up.${id}`)}</h3><p>${upText(id, have + 1)}</p><span class="rank" title="${t('reward.rank', have + 1, max)}">${max > 1 ? Array.from({ length: max }, (_x, k) => `<i class="${k <= have ? 'f' : ''}"></i>`).join('') : ''}</span></button>`; }).join('')}</div><div class="row">${rerolls > 0 ? btn('reroll', 'reroll', t('reward.reroll', rerolls)) : ''}</div></div>`); });
  }
  weapons(ids: WeaponId[], hand: WeaponId | null, free: boolean): void { this.put('reward', () => el(`<div id="reward" class="veil all"><h2 class="head">${t('reward.weapon')}</h2><div class="cards">${ids.map((id, i) => `<button class="card play" style="--i:${i}" data-a="arm" data-v="${id}">${this.host.touch ? '' : `<kbd>${i + 1}</kbd>`}${icon(id)}<h3>${tk(`wp.${id}`)}</h3><p>${tk(`wp.${id}.d`)}</p><small>${free ? t('reward.second') : t('reward.replace', tk(`wp.${hand ?? 'snapwick'}`))}</small></button>`).join('')}</div><div class="row">${btn('arm', 'close', t('reward.keep'))}</div></div>`)); }
  dead(tip: string): void { this.put('dead', () => el(`<div class="veil"><div class="mid"><h2 class="head">${t('dead.title')}</h2><p class="lead">${tip}</p><p>${t('dead.keep')}</p>${btn('rekindle', 'flame', t('dead.again'), { main: true })}${this.host.data().settings.difficulty !== 'ember' ? btn('easier', 'health', t('dead.easier')) : ''}${btn('menu', 'home', t('pause.menu'))}</div></div>`)); }
  over(r: RunState, record: boolean, tip: string, finished: boolean): void { this.put('over', () => el(`<div class="veil"><div class="mid"><h2 class="head">${t(finished ? 'done.dailyDone' : 'dead.title')}</h2><p class="lead">${t('dead.endless', r.step)}</p><p style="font-size:2em;color:var(--hot)">${t('dead.score', num(r.score))}</p>${record ? `<p class="tapline">${icon('flame')}<span>${t('dead.record')}</span></p>` : ''}${finished ? '' : `<p>${tip}</p>`}${btn('again', 'restart', t('dead.retry'), { main: true })}${btn('menu', 'home', t('done.menu'))}</div></div>`)); }
  done(region: number, r: RunState, final: boolean): void {
    const acc = r.shots ? Math.min(100, (100 * r.hits) / r.shots) : 0, st: [Key, string][] = [['done.time', clock(r.time)], ['done.kills', num(r.kills)], ['done.dark', num(r.dark)], ['done.accuracy', `${Math.round(acc)} %`], ['done.perfect', num(r.perfect)], ['done.deaths', r.deaths ? num(r.deaths) : t('done.noDeaths')], ['done.score', num(r.score)]];
    this.put('done', () => el(`<div class="veil${final ? ' dawn' : ''}"><div class="mid"><h2 class="head" style="font-size:${final ? 4.6 : 3.4}em">${final ? t('done.final') : t('done.region', tk(`region.${region}`))}</h2><p class="lead">${final ? t('done.finalText') : tk(`done.tale.${region}`)}</p><div class="stats">${st.map(([k, v]) => `<span>${t(k)}</span><b>${v}</b>`).join('')}</div>${final ? btn('menu', 'home', t('done.menu'), { main: true }) : btn('next', 'flame', t('done.next', tk(`region.${region + 1}`)), { main: true })}</div></div>`));
  }
  /** The opening: dark bars, one sentence at a time. */
  story(): void { this.put('story', () => el(`<div id="story"><p aria-live="polite"></p><small>${t(this.host.touch ? 'story.skipTouch' : 'story.skip')}</small></div>`)); }
  tell(key: Key | ''): void { const p = this.node?.querySelector('p'); if (this.name !== 'story' || !p) return; if (key) p.textContent = t(key); p.classList.toggle('on', key !== ''); }
  deeds(): void { this.put('deeds', () => { const d = this.host.data(); return el(`<div class="veil all"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h2 class="head">${t('title.deeds')} <span style="font:500 .5em 'Grenze'">${t('ach.count', DEEDS.filter((q) => d.deeds[q]).length, DEEDS.length)}</span></h2>${btn('title', 'back', t('set.back'))}</div><div class="scroll deeds">${DEEDS.map((q: Deed) => `<div class="deed${d.deeds[q] ? ' got' : ''}">${icon(d.deeds[q] ? 'deeds' : 'lock')}<span><b>${tk(`ach.${q}`)}</b>${tk(`ach.${q}.d`)}</span></div>`).join('')}</div></div>`); }); }
  /** Everything the game expects a player to know: controls with the player's own keys, the light, the goals. */
  help(back: string): void {
    this.put('help', () => {
      const T = this.host.touch, keys = this.host.data().settings.keys, own = (a: Action): string => (T ? icon(a) : keys[a].filter(Boolean).map((c) => glyph(c, true)).join(' ')), tx = (k: string): string => (T && tk(`help.${k}Touch.d`)) || tk(`help.${k}.d`);
      const row = (pic: string, name: string, k: string): string => `<div class="how"><span class="pic">${pic}</span><p><b>${name}</b>${tx(k)}</p></div>`, act = (a: Action): string => row(own(a), t(`act.${a}` as Key), a), topic = (ic: string, k: string): string => row(icon(ic), tk(`help.${k}`), k);
      const bar = (k: string, v: number, c: string): string => row(`<span class="gauge smp ${c}">${icon(c === 'life' ? 'health' : 'lantern')}<span class="bar"><i style="transform:scaleX(${v})"></i>${c === 'life' ? '' : '<u style="left:30%"></u><u style="left:70%"></u>'}</span></span>`, tk(`help.${k}`), k);
      const walk = T ? icon('move') : (['fwd', 'left', 'back', 'right'] as const).map((a) => glyph(keys[a][0], true)).join(' '), body = this.helpTab === 'light' ? bar('bar', 0.55, '') + topic('flame', 'ember') + bar('dark', 0.22, 'dark') + bar('bright', 0.88, 'bright') + bar('dry', 0.04, 'dark') + bar('life', 0.8, 'life') + (T ? '' : row(`${icon('dash')} ${icon('flare')}`, t('help.ready'), 'ready'))
        : this.helpTab === 'goal' ? `<div class="how tale"><span class="pic">${icon('flame')}</span><p><b>${t('help.tale')}</b>${t('help.tale.d')}</p>${back === 'title' ? btn('story', 'flame', t('help.watch')) : ''}</div>` + topic('beacon', 'lamp') + topic('goal', 'mark') + topic('stubborn', 'circle') + topic('wisp', 'wisp') + topic('bell', 'bell') + topic('danger', 'pool') + topic('deeds', 'up')
        : row(walk, t('help.move'), 'move') + row(T ? icon('look') : `<span class="gl">${icon('mouse')}${t('help.mouse')}</span>`, t('help.look'), 'look') + (['fire', 'flare', 'dash', 'jump', 'swap', 'pause'] as const).map(act).join('');
      const tabs: [string, Key][] = [['ctl', 'help.tabCtl'], ['light', 'help.tabLight'], ['goal', 'help.tabGoal']];
      return el(`<div class="veil all"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h2 class="head">${t('title.help')}</h2>${btn(back, 'back', t('set.back'))}</div><div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-a="helptab" data-v="${k}" aria-selected="${this.helpTab === k}">${t(n)}</button>`).join('')}</div><div class="scroll help">${body}</div></div>`);
    });
  }
  /** Graphics control: one step down, five bars, one step up, and the automatic choice. */
  private power(): string {
    const s = this.host.data().settings, now = this.host.power(), i = LEVELS.indexOf(now), auto = s.quality === 'auto', step = (d: -1 | 1, n: Key): string => { const q = LEVELS[i + d]; return `<button data-a="set" data-v="quality=${q ?? now}" aria-label="${t(n)}"${q ? '' : ' aria-disabled="true"'}>${d < 0 ? '\u2212' : '+'}</button>`; };
    return `<div class="opt"><span>${t('set.quality')}</span><div class="power" role="group" aria-label="${t('set.quality')}">${step(-1, 'set.less')}<span class="bars${auto ? ' auto' : ''}">${LEVELS.map((q, k) => `<button data-a="set" data-v="quality=${q}" class="${k <= i ? 'on' : ''}" aria-pressed="${!auto && q === now}" aria-label="${t(`set.${q}` as Key)}"><i style="height:${30 + k * 17.5}%"></i></button>`).join('')}</span>${step(1, 'set.more')}<button class="aut" data-a="set" data-v="quality=auto" aria-pressed="${auto}">${t('set.auto')}</button></div></div><p class="note ok"><b>${auto ? `${t('set.auto')}: ` : ''}${t(`set.${now}` as Key)}.</b> ${t(auto ? 'set.auto.d' : (`set.${now}.d` as Key))}</p>`;
  }
  settings(back: string): void {
    this.put('settings', () => {
      const s = this.host.data().settings, D = defaultSettings(); void D; const opt = (n: string, c: string): string => `<div class="opt"><span>${n}</span>${c}</div>`, seg = (k: keyof Settings, l: [string, string][]): string => `<div class="seg" role="group">${l.map(([v, n]) => `<button data-a="set" data-v="${k}=${v}" aria-pressed="${String(s[k]) === v}">${n}</button>`).join('')}</div>`, rng = (k: keyof Settings, a: number, b: number, st: number, n: string): string => `<div class="rng"><input type="range" aria-label="${n}" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${String(s[k])}"><b>${this.fmt(k, Number(s[k]))}</b></div>`, on = (k: keyof Settings): string => seg(k, [['true', t('set.on')], ['false', t('set.off')]]);
      const slider = (n: Key, k: keyof Settings, a: number, b: number, st: number): string => opt(t(n), rng(k, a, b, st, t(n))); const daily = this.host.run()?.mode === 'daily'; let body = '';
      if (this.tab === 'play') body = `${daily ? '' : opt(t('set.difficulty'), seg('difficulty', (['ember', 'flame', 'ash'] as Difficulty[]).map((q) => [q, t(`diff.${q}` as Key)]))) + `<p class="note ok">${t(`diff.${s.difficulty}.d` as Key)}</p>`}${opt(t('set.lang'), seg('lang', [['en', 'English'], ['de', 'Deutsch']]).replace(`data-v="lang=${getLang()}" aria-pressed="false"`, `data-v="lang=${getLang()}" aria-pressed="true"`))}${this.host.touch ? '' : slider('set.sens', 'sens', 0.1, 3, 0.05)}${opt(t('set.invert'), on('invert'))}`;
      else if (this.tab === 'view') body = `${this.power()}${slider('set.res', 'res', 0.5, 1, 0.05)}${opt(t('set.cap'), seg('cap', [['30', '30'], ['60', '60'], ['0', t('set.capOff')]]))}${opt(t('set.fps'), on('fps'))}${slider('set.brightness', 'brightness', 0.6, 1.6, 0.05)}${slider('set.fov', 'fov', 60, 110, 1)}${slider('set.shake', 'shake', 0, 1.5, 0.05)}${slider('set.bob', 'bob', 0, 1.5, 0.05)}${opt(t('set.flashes'), on('flashes'))}`;
      else if (this.tab === 'sound') body = `${this.host.muted() ? `<p class="note">${t('set.muted')}</p>` : ''}${slider('set.master', 'master', 0, 1, 0.02)}${slider('set.music', 'music', 0, 1, 0.02)}${slider('set.sfx', 'sfx', 0, 1, 0.02)}${opt(t('set.subs'), on('subs'))}`;
      else if (this.tab === 'touch') body = `${slider('set.sens', 'touchSens', 0.2, 3, 0.05)}${opt(t('set.autofire'), on('autofire'))}${slider('set.assist', 'assist', 0, 1, 0.05)}${btn('editbuttons', 'move', t('set.move'))}`;
      else body = `<div class="keys">${ACTIONS.map((a) => `<div class="keyrow"><span>${t(`act.${a}` as Key)}</span>${([0, 1] as const).map((i) => { const w = this.capture?.a === a && this.capture.i === i; return `<button data-a="bind" data-v="${a}:${i}" class="${w ? 'wait' : ''}">${w ? '\u2026' : s.keys[a][i] ? esc(label(s.keys[a][i])) : '\u2013'}</button>`; }).join('')}</div>`).join('')}</div><p class="note${this.capture && this.note === t('set.press') ? ' ok' : ''}">${this.note}</p>${btn('resetkeys', 'restart', t('set.reset'))}`;
      const tabs: [string, Key][] = [['play', 'set.play'], ['view', 'set.view'], ['sound', 'set.sound'], this.host.touch ? ['touch', 'set.touch'] : ['keys', 'set.keys']];
      return el(`<div class="veil"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h2 class="head">${t('set.title')}</h2>${btn(back, 'back', t('set.back'))}</div><div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-a="tab" data-v="${k}" aria-selected="${this.tab === k}">${t(n)}</button>`).join('')}</div><div class="scroll"><div class="opts"${this.tab === 'keys' ? ' style="width:min(54em,100%)"' : ''}>${body}</div></div></div>`);
    });
  }
  editButtons(): void { this.put('edit', () => { const e = el(`<div style="background:none;pointer-events:none;align-items:flex-start"><div style="pointer-events:auto;background:#0a0706d0;padding:.8em 1.2em;max-width:44vw"><p style="margin-bottom:.5em">${t('set.moveHint')}</p><div class="corner">${btn('editdone', 'check', t('set.done'))}${btn('resetbuttons', 'restart', t('set.reset'))}</div></div></div>`); return e; }); }
  error(k: Key, retry: boolean): void { this.put('error', () => el(`<div class="veil all" style="align-items:center;justify-content:center;text-align:center;gap:1em"><p class="lead">${t(k)}</p>${retry ? btn('reload', 'restart', t('err.retry'), { main: true }) : ''}</div>`)); }
}
