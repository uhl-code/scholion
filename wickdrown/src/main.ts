import './ui/style.css';
import { Game } from './app/game.ts';
import { langOf, setLang, t } from './app/i18n.ts';

declare const __QA__: boolean;
const canvas = document.getElementById('view') as HTMLCanvasElement, ui = document.getElementById('ui') as HTMLElement;
function fail(k: 'err.webgl' | 'err.load'): void { setLang(langOf(navigator.language)); const p = document.createElement('p'); p.style.cssText = 'position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:2em;pointer-events:auto'; p.textContent = t(k); ui.replaceChildren(p); }
let game: Game | null = null; try { game = new Game(canvas, ui); } catch { fail('err.webgl'); }
if (game) { const g = game; g.start().catch((e: unknown) => { if (__QA__) console.error(e); fail('err.load'); }); if (__QA__) void import('./qa/api.ts').then((m) => { m.expose(g); }); }
