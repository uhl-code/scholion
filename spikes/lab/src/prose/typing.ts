// Typing by script (M00-11a): one character at a time through the browser's own editing
// (`execCommand('insertText')`), which reaches ProseMirror as a typed character does – the browser
// changes the DOM, ProseMirror reads the change and dispatches a transaction, the binding writes it
// to Loro. The same on every device, without a person, and in every engine; what it cannot measure
// is the wait for the next frame, which Event Timing measures while a person types (hand.ts).
import { summarize, type Timing } from '../shared/stats.ts';

/** Where in the section the caret is: in its first, middle and last paragraph. */
export const PLACES = ['start', 'middle', 'end'] as const;
export type Place = (typeof PLACES)[number];

export interface PlaceTiming {
  readonly place: Place;
  /**
   * The main thread's work per character, painting left out: from the character until the editor
   * and Loro hold it and the page is laid out again.
   */
  readonly work: Timing;
}

/** What is typed into: an editor, or a plain editable element for comparison. */
export interface TypingSurface {
  readonly element: HTMLElement;
  /** The length of the text as the surface's owner knows it: the editor's document, not the DOM. */
  readonly length: () => number;
}

export interface TypingEnvironment {
  readonly now: () => number;
  /** Resolves in the next animation frame. */
  readonly frame: () => Promise<void>;
}

/** Words of the section's kind, so that a line fills and wraps as real text does. */
const TYPED = 'zwar hat der Gläubiger einen Anspruch auf Ersatz doch bleibt die Frist zu prüfen ';

/** Frames between two characters: the browser paints and idles between them, as between keys. */
const FRAMES_BETWEEN = 2;

function textNodes(element: Element): Text[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    // Citations and formulas are not editable; the marks' text is.
    if (node instanceof Text && node.parentElement?.closest('[contenteditable=false]') === null) {
      nodes.push(node);
    }
  }
  return nodes;
}

/** Puts the caret into the last run of text of the paragraph at `place`, after a word. */
export async function placeCaret(
  { element }: TypingSurface,
  place: Place,
  frame: () => Promise<void>,
): Promise<void> {
  const paragraphs = [...element.querySelectorAll('p')];
  const index = { start: 0, middle: Math.floor(paragraphs.length / 2), end: paragraphs.length - 1 };
  const paragraph = paragraphs[index[place]];
  const text = (paragraph === undefined ? [] : textNodes(paragraph)).findLast(
    ({ length }) => length > 20,
  );
  if (text === undefined) throw new Error(`no text to type into at the ${place}`);
  element.focus({ preventScroll: true });
  const middle = text.data.indexOf(' ', Math.floor(text.length / 2));
  document.getSelection()?.collapse(text, middle < 0 ? text.length : middle + 1);
  // ProseMirror learns of the new selection from `selectionchange`, a task later; and where the
  // browser skips paragraphs off screen, their heights settle once the page is there.
  for (let frames = 0; frames < 4; frames++) {
    text.parentElement?.scrollIntoView({ block: 'center' });
    await frame();
  }
}

async function typeAt(
  surface: TypingSurface,
  place: Place,
  characters: number,
  { now, frame }: TypingEnvironment,
): Promise<PlaceTiming> {
  await placeCaret(surface, place, frame);
  const work: number[] = [];
  for (let index = 0; index < characters; index++) {
    for (let frames = 0; frames < FRAMES_BETWEEN; frames++) await frame();
    const before = surface.length();
    const character = TYPED.charAt(index % TYPED.length);
    const start = now();
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only way for a script to type through the browser's own editing in every engine
    document.execCommand('insertText', false, character);
    // ProseMirror reads the DOM in a MutationObserver's callback, a microtask queued before this one.
    await Promise.resolve();
    surface.element.getBoundingClientRect();
    const done = now();
    if (surface.length() !== before + 1) {
      throw new Error(`typing at the ${place} did not reach the text (character ${String(index)})`);
    }
    work.push(done - start);
  }
  return { place, work: summarize(work) };
}

/** Types `characters` at the start, the middle and the end of the surface's text. */
export async function typeByScript(
  surface: TypingSurface,
  characters: number,
  environment: TypingEnvironment,
): Promise<PlaceTiming[]> {
  const timings: PlaceTiming[] = [];
  for (const place of PLACES) {
    timings.push(await typeAt(surface, place, characters, environment));
  }
  return timings;
}
