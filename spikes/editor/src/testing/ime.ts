// An input method for browser tests (M00-11b): Chromium's DevTools Protocol composes text the way
// an input method does, with the browser's own composition and input events. Firefox and WebKit have
// no counterpart, so the tests that use it run in Chromium only; M00-11i is about the devices.
//
// One difference: this one is deaf. When the page breaks a composition off, the browser tells a real
// input method to start afresh; what that does with its letters is its own affair. This one sends
// its whole text again, the worst it could do.
import type {} from '@vitest/browser-playwright'; // types what `cdp()` returns
import type { EditorView } from '@tiptap/pm/view';
import { cdp, server } from 'vitest/browser';

export const CAN_COMPOSE = server.browser === 'chromium';

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });

/** Shows each text in turn as the composition, the caret behind it; an empty one takes it back. */
export async function compose(...texts: readonly string[]): Promise<void> {
  for (const text of texts) {
    await cdp().send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    await frame();
  }
}

/** Composes over the characters from `start` to `end` of the text box, as autocorrection does. */
export async function composeOver(start: number, end: number, text: string): Promise<void> {
  await cdp().send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
    replacementStart: start,
    replacementEnd: end,
  });
  await frame();
}

/** Ends the composition with `text`. */
export async function commit(text: string): Promise<void> {
  await cdp().send('Input.insertText', { text });
  // ProseMirror tidies up 20 ms after a composition.
  await new Promise((resolve) => setTimeout(resolve, 40));
}

/** "nihon" in kana, turned into kanji. */
export async function japanese(): Promise<void> {
  await compose('n', 'に', 'にh', 'にほ', 'にほn', 'にほん', '日本');
  await commit('日本');
}

/** Two syllables, the second begun by the key that ends the first. */
export async function korean(): Promise<void> {
  await compose('ㅎ', '하', '한');
  await cdp().send('Input.insertText', { text: '한' });
  await compose('ㄱ', '그', '글');
  await commit('글');
}

/** Counts the compositions of the page. A start without an end before it was broken off. */
export class CompositionCount {
  started = 0;
  ended = 0;
  readonly #stop = new AbortController();

  constructor() {
    const listen = { capture: true, signal: this.#stop.signal };
    document.addEventListener('compositionstart', () => (this.started += 1), listen);
    document.addEventListener('compositionend', () => (this.ended += 1), listen);
  }

  get brokenOff(): number {
    return this.started - this.ended;
  }

  stop(): void {
    this.#stop.abort();
  }
}

/**
 * A finger on `target`. ProseMirror then takes a composition for ended, while the browser goes on
 * composing.
 */
export function touch(view: EditorView, target: Element = view.dom): void {
  const touches = [new Touch({ identifier: 1, target })];
  target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches }));
  if (view.composing) throw new Error('ProseMirror still takes the composition for running');
}

/** Keys as the page gets them while an input method uses them itself: Enter takes a candidate. */
export function pressWhileComposing(target: HTMLElement, key: string, ctrlKey = false): boolean {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey,
    isComposing: true,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
