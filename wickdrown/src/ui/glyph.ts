import { label } from '../app/input.ts';
import { icon } from './icons.ts';

/** How a key looks on screen. With `word`, mouse buttons are also named: the picture alone leaves people guessing. */
export function glyph(code: string, word = false): string {
  if (!code) return ''; const m = code === 'Mouse0' ? 'mouseL' : code === 'Mouse2' ? 'mouseR' : ''; const name = label(code).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return m ? `<span class="gl">${icon(m)}${word ? name : ''}</span>` : `<kbd>${name}</kbd>`;
}
