// What the sentence-anchor property (M00-10d) knows without asking Loro. Every character typed in a
// run is a code point of its own, so a code point names a character — until an undo or redo brings
// a deleted one back, as a new character with the same code point. A code point that no device's
// step ever removed therefore names one living character on every device that has it. Every anchor
// written is registered with the character it was made on and the text around it then; the order
// of two characters never changes, so a dead anchor's former place lies between the characters
// that were on its left and on its right.
import { expect, vi } from 'vitest';
import { type Anchors, resolveCursor, type Written } from '../anchors.ts';

export interface CodePoint {
  readonly cp: string;
  /** UTF-16 offset, as Loro counts. */
  readonly offset: number;
}

export function codePoints(text: string): CodePoint[] {
  const points: CodePoint[] = [];
  let offset = 0;
  for (const cp of text) {
    points.push({ cp, offset });
    offset += cp.length;
  }
  return points;
}

/** The target of a cursor at the end of the text, which is bound to no character. */
const END = '';

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The character an anchor was made on, and which characters were on its left and right then. */
interface Target {
  readonly cp: string;
  readonly left: ReadonlySet<string>;
  readonly right: ReadonlySet<string>;
}

/** What one check found, for the coverage the property demands. */
export interface Checked {
  /** Dead anchors whose former place at least one character constrained. */
  readonly placed: number;
  /** Living anchors on a character outside the BMP. */
  readonly astral: number;
}

export class Oracle {
  readonly #targets = new Map<string, Target>();
  /** Code points that a step of some device removed: they may name more than one character. */
  readonly deleted = new Set<string>();
  /**
   * Code points that once stood in a device's text twice, because undos on both devices brought
   * the same character back. They name two characters also when only one copy is left.
   */
  readonly doubled = new Set<string>();

  /**
   * An anchor written on a device whose text is `text` now: on a character, or at the end, where
   * only prepareShallow() puts one.
   */
  register(written: Written, text: string): void {
    const points = codePoints(text);
    const index =
      written.offset === text.length
        ? points.length
        : points.findIndex(({ offset }) => offset === written.offset);
    const target = index === points.length ? { cp: END } : points[index];
    if (target === undefined) throw new Error(`no character at ${String(written.offset)}`);
    this.#targets.set(hex(written.bytes), {
      cp: target.cp,
      left: new Set(points.slice(0, index).map(({ cp }) => cp)),
      right: new Set(points.slice(index + 1).map(({ cp }) => cp)),
    });
  }

  /** The code point an anchor was made on. */
  targetOf(bytes: Uint8Array): string | undefined {
    return this.#targets.get(hex(bytes))?.cp;
  }

  /** A device's own step changed its text from `before` to `after`. */
  noteStep(before: string, after: string): void {
    const now = new Set(after);
    for (const cp of before) if (!now.has(cp)) this.deleted.add(cp);
    this.#count(after);
  }

  /** How often each code point stands in the text. */
  #count(text: string): Map<string, number> {
    const count = new Map<string, number>();
    for (const cp of text) {
      const copies = (count.get(cp) ?? 0) + 1;
      count.set(cp, copies);
      if (copies > 1) this.doubled.add(cp);
    }
    return count;
  }

  /** Every anchor in the device's ledger resolves, and where the oracle says it must. */
  check(anchors: Anchors, where: string): Checked {
    const text = anchors.text.toString();
    const points = codePoints(text);
    const at = new Map<number, string>(points.map(({ cp, offset }) => [offset, cp]));
    const count = this.#count(text);
    let placed = 0;
    let astral = 0;
    for (const id of anchors.ids()) {
      const label = `${where}: ${id}`;
      const bytes = anchors.bytes(id);
      if (bytes === undefined) throw new Error(`${label} has no anchor`);
      const target = this.#targets.get(hex(bytes));
      if (target === undefined) throw new Error(`${label}: anchor never registered`);
      const resolved = resolveCursor(anchors.doc, bytes);
      if (resolved === undefined) throw new Error(`${label} does not resolve`);
      const { offset, dead } = resolved;
      expect(offset === text.length || at.has(offset), `${label} at ${String(offset)}`).toBe(true);
      if (target.cp === END) {
        expect({ offset, dead }, `${label} at the end`).toEqual({
          offset: text.length,
          dead: false,
        });
        continue;
      }
      if (!this.deleted.has(target.cp)) {
        // Never removed: one living character, and the anchor on it.
        expect(count.get(target.cp), `${label} target`).toBe(1);
        expect(dead, `${label} dead`).toBe(false);
      }
      if (!dead) {
        expect(at.get(offset), `${label} exact`).toBe(target.cp);
        if (target.cp.length === 2) astral++;
        continue;
      }
      if (resolved.update === undefined) throw new Error(`${label}: dead without update`);
      expect(resolveCursor(anchors.doc, resolved.update), `${label} update`).toEqual({
        offset,
        dead: false,
        update: undefined,
      });
      // The former place: after every never-removed character that was on its left, before every
      // one that was on its right.
      let constrained = false;
      for (const point of points) {
        if (this.deleted.has(point.cp)) continue;
        if (target.left.has(point.cp)) {
          expect(point.offset < offset, `${label} after ${point.cp}`).toBe(true);
          constrained = true;
        } else if (target.right.has(point.cp)) {
          expect(point.offset >= offset, `${label} before ${point.cp}`).toBe(true);
          constrained = true;
        }
      }
      if (constrained) placed++;
    }
    return { placed, astral };
  }
}

/**
 * Catches what Loro prints while it runs: it reports a cursor it cannot resolve on the console.
 * Returns a function that lists the messages so far. Restore with `vi.restoreAllMocks()`.
 */
export function quietLoro(): () => string[] {
  const messages: string[] = [];
  const keep = (...args: unknown[]): void => {
    messages.push(args.map(String).join(' '));
  };
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation(keep);
  }
  return () => [...messages];
}
