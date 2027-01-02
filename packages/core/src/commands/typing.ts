// When typing goes on with the step that undo takes back, and when it starts a new one
// (docs/ux/interaction.md#undo-toasts-and-confirmations). Loro's own merging counts from a step's
// first change and would cut steady typing inside words (M00-11f).
import type { ContainerID } from 'loro-crdt';

/** A pause that ends a typing step. */
export const PAUSE_MS = 500;

/** What one key, or one change of an input method, did to a text. */
export interface Typed {
  readonly text: ContainerID;
  readonly at: number;
  /** How many characters went and came there. */
  readonly removed: number;
  readonly inserted: number;
  readonly startsWord: boolean;
}

/** What the caller knows about a change that the author typed. */
export interface Typing {
  /** The same for all changes of one composition of an input method, and never used again. */
  readonly composition?: number;
}

/** Where typing left off. */
export interface TypingStep extends Typing {
  readonly text: ContainerID;
  readonly end: number;
  readonly time: number;
}

export const stepAfter = (typed: Typed, typing: Typing, time: number): TypingStep => ({
  ...typing,
  text: typed.text,
  end: typed.at + typed.inserted,
  time,
});

export function goesOn(
  step: TypingStep,
  { text, at, removed, startsWord }: Typed,
  { composition }: Typing,
  time: number,
): boolean {
  // However long the author looks for the right characters, and wherever they end up.
  if (composition !== undefined && composition === step.composition) return true;
  const isNext = text === step.text && (at === step.end || at + removed === step.end);
  return isNext && !startsWord && time - step.time < PAUSE_MS;
}
