// Sentence anchors as the sentence ledger keeps them (docs/tech/versioning.md, Identity tracking;
// M00-10d): a Loro cursor at a sentence's first character, encoded into the sentence's record
// (`SentenceRecord.anchor`, data-model.md), and what the command layer does so that anchors follow
// undo and redo. One block's text stands for the prose; how loro-prosemirror's runs of text change
// under an anchor is M00-11f's question.
// The property tests run this in Node, so it takes Loro's default entry (outline.ts).
import { Cursor, type LoroDoc, LoroMap, type LoroText, type Value } from 'loro-crdt';
import type { Carried, CursorCarrier } from './history.ts';
import { SYSTEM_ORIGIN } from './outline-types.ts';

export type SentenceId = `snt-${string}`;

/** Where an anchor resolves to. */
export interface Resolved {
  /** UTF-16 offset in the text, as Loro counts. */
  readonly offset: number;
  /**
   * Whether the anchored character is deleted. Loro then resolves to its former place and offers a
   * cursor on a living character there (`update`).
   */
  readonly dead: boolean;
  readonly update: Uint8Array | undefined;
}

/** An anchor written: by setting it, by re-anchoring it, or by an undo or redo carrying it. */
export interface Written {
  readonly id: SentenceId;
  readonly bytes: Uint8Array;
  readonly offset: number;
}

/** An anchor a step carried, and what give() wrote for it, if anything. */
export interface Given extends CarriedAnchor {
  readonly written: Written | undefined;
  /** Whether the sentence's head was not where Loro put the cursor, but near it. */
  readonly corrected: boolean;
}

/**
 * What a step carries for one anchor: its ID, the bytes it had when the cursor was made, and the
 * first characters of its sentence then.
 */
interface CarriedAnchor {
  readonly id: SentenceId;
  readonly was: Uint8Array;
  readonly head: string;
}

/** Code points of a sentence's start that a carried anchor must find again. */
const HEAD_LENGTH = 4;
/** How many code points either side of Loro's place a carried anchor looks for its head. */
export const HEAD_WINDOW = 16;

/** The origins of the ledger's writes and of the carrier's, which the undo stack ignores. */
export const LEDGER_ORIGIN = `${SYSTEM_ORIGIN}ledger.anchor`;
const CARRY_ORIGIN = `${SYSTEM_ORIGIN}ledger.carry`;

const isSentenceId = (key: string): key is SentenceId => key.startsWith('snt-');

function carriedAnchors(value: Value): CarriedAnchor[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const { id, was, head } = item as Record<string, Value>;
    return typeof id === 'string' &&
      isSentenceId(id) &&
      was instanceof Uint8Array &&
      typeof head === 'string'
      ? [{ id, was, head }]
      : [];
  });
}

/** The first `HEAD_LENGTH` code points of `text` from `offset`. */
function headAt(text: string, offset: number): string {
  return Array.from(text.slice(offset, offset + 2 * HEAD_LENGTH))
    .slice(0, HEAD_LENGTH)
    .join('');
}

/**
 * Where `head` starts nearest to `offset`, within `HEAD_WINDOW` code points either side; the
 * nearer one first, the left one first at equal distance.
 */
export function findHead(text: string, head: string, offset: number): number | undefined {
  const starts: number[] = [];
  let at = 0;
  for (const cp of text) {
    starts.push(at);
    at += cp.length;
  }
  if (head === '') return undefined;
  const found = starts.findIndex((start) => start >= offset);
  const index = found < 0 ? starts.length : found;
  for (let distance = 0; distance <= HEAD_WINDOW; distance++) {
    for (const candidate of distance === 0 ? [index] : [index - distance, index + distance]) {
      const start = starts[candidate];
      if (start !== undefined && text.startsWith(head, start)) return start;
    }
  }
  return undefined;
}

export function resolveCursor(doc: LoroDoc, bytes: Uint8Array): Resolved | undefined {
  const cursor = Cursor.decode(bytes);
  // Freed only once Loro answered: should getCursorPos panic, as Loro 1.20.0 did in a shallow
  // document, the cursor stays borrowed and free() would throw.
  const found = doc.getCursorPos(cursor);
  cursor.free();
  if (found === undefined) return undefined;
  const update = found.update?.encode();
  found.update?.free();
  return { offset: found.offset, dead: update !== undefined, update };
}

export class Anchors implements CursorCarrier {
  readonly doc: LoroDoc;
  readonly text: LoroText;
  readonly #ledger: LoroMap;
  /** What the last give() did, for the tests. */
  #given: Given[] = [];

  constructor(doc: LoroDoc, text: LoroText) {
    this.doc = doc;
    this.text = text;
    this.#ledger = doc.getMap('ledger');
  }

  ids(): SentenceId[] {
    return this.#ledger.keys().filter(isSentenceId);
  }

  bytes(id: SentenceId): Uint8Array | undefined {
    const record = this.#ledger.get(id);
    if (!(record instanceof LoroMap)) return undefined;
    const anchor: unknown = record.get('anchor');
    return anchor instanceof Uint8Array ? anchor : undefined;
  }

  resolve(id: SentenceId): Resolved | undefined {
    const bytes = this.bytes(id);
    return bytes === undefined ? undefined : resolveCursor(this.doc, bytes);
  }

  /**
   * A cursor on the character at `offset`, encoded; none at the end of the text, where Loro makes a
   * cursor bound to no character, or inside a surrogate pair, where it makes none.
   */
  #cursorAt(offset: number): Uint8Array | undefined {
    if (offset >= this.text.length) return undefined;
    const cursor = this.text.getCursor(offset);
    if (cursor?.pos() === undefined) return undefined;
    try {
      return cursor.encode();
    } finally {
      cursor.free();
    }
  }

  /**
   * Writes an anchor with the origin its commit will have, set before every write, not only at the
   * commit: Loro 1.21.1 commits what is pending when it resolves a cursor on a deleted character,
   * with the origin set for the next commit if there is one, once, and without one otherwise. The
   * undo stack would record such a write as a step of its own, and an undo would take it back
   * instead of the author's last change (anchors.test.ts).
   */
  #write(id: SentenceId, bytes: Uint8Array, offset: number, origin = LEDGER_ORIGIN): Written {
    this.doc.setNextCommitOrigin(origin);
    const record = this.#ledger.get(id);
    const map = record instanceof LoroMap ? record : this.#ledger.setContainer(id, new LoroMap());
    map.set('anchor', bytes);
    return { id, bytes, offset };
  }

  /**
   * Records a sentence that starts at `offset`, as the ledger's commit does for a new segment. The
   * caller commits, with `LEDGER_ORIGIN`, which the undo stack ignores.
   */
  set(id: SentenceId, offset: number): Written | undefined {
    const bytes = this.#cursorAt(offset);
    return bytes === undefined ? undefined : this.#write(id, bytes, offset);
  }

  /**
   * Re-anchors like step 8 of the ledger's commit: a dead anchor moves to the character at its
   * former place, if there is one; a living one stays, so that the ledger writes nothing it need
   * not. The caller commits.
   */
  reanchor(id: SentenceId): Written | undefined {
    const resolved = this.resolve(id);
    if (resolved?.dead !== true) return undefined;
    return this.set(id, resolved.offset);
  }

  /**
   * Before a shallow snapshot, which drops the history that resolves a dead anchor: every dead
   * anchor moves to its former place, at the end of the text too, where Loro's cursor is bound to
   * no character and follows the end. The caller commits.
   */
  prepareShallow(): Written[] {
    const written: Written[] = [];
    for (const id of this.ids()) {
      const resolved = this.resolve(id);
      if (resolved?.dead !== true) continue;
      const bytes =
        this.#cursorAt(resolved.offset) ??
        (() => {
          const end = this.text.getCursor(this.text.length);
          try {
            return end?.encode();
          } finally {
            end?.free();
          }
        })();
      if (bytes !== undefined) written.push(this.#write(id, bytes, resolved.offset));
    }
    return written;
  }

  // --- the carrier --------------------------------------------------------------------------

  /**
   * Fresh cursors for every living anchor, made now: Loro moves a step's cursors by the place at
   * which each was made, so a stored anchor, made before the text in front of it changed, would
   * come back in the wrong place (M00-10d). The spike carries all anchors of its one block; the
   * command layer of M04 carries those of the blocks the step touches.
   */
  take(): Carried {
    const anchors: CarriedAnchor[] = [];
    const cursors: Uint8Array[] = [];
    const text = this.text.toString();
    for (const id of this.ids()) {
      const was = this.bytes(id);
      if (was === undefined) continue;
      const resolved = resolveCursor(this.doc, was);
      if (resolved === undefined || resolved.dead) continue;
      const fresh = this.#cursorAt(resolved.offset);
      if (fresh === undefined) continue;
      anchors.push({ id, was, head: headAt(text, resolved.offset) });
      cursors.push(fresh);
    }
    return { value: anchors.map(({ id, was, head }) => ({ id, was, head })), cursors };
  }

  /**
   * After an undo or redo: an anchor whose character at the time the step's cursors were made is
   * dead now moves to where the step put its cursor — the character the undo brought back. It
   * moves also when it was re-anchored since, because that followed the change now undone. An
   * anchor whose character lives keeps it: a cursor moved by positions is no better than one bound
   * to the character itself.
   *
   * Loro 1.21.1 moves a carried cursor one place too far for every character outside the BMP that
   * a change since the step inserted in front of it, the other device's changes and the ledger's
   * own writes alike (anchors.test.ts). So the anchor moves only
   * to where the sentence's first characters are again: where Loro put it, or the nearest place
   * within a few characters. Where they are not — the other device changed them, or deleted them
   * for good — it stays dead, and the ledger's similarity pass finds the sentence.
   */
  give(carried: Carried): void {
    const text = this.text.toString();
    this.#given = carriedAnchors(carried.value).map((anchor, index) => {
      const nothing = { ...anchor, written: undefined, corrected: false };
      const bytes = carried.cursors[index];
      if (bytes === undefined || resolveCursor(this.doc, anchor.was)?.dead !== true) return nothing;
      const moved = resolveCursor(this.doc, bytes);
      if (moved === undefined) return nothing;
      const offset = findHead(text, anchor.head, moved.offset);
      const now = this.resolve(anchor.id);
      if (offset === undefined || (now?.dead === false && now.offset === offset)) return nothing;
      const fresh = this.#cursorAt(offset);
      return {
        ...anchor,
        written: fresh && this.#write(anchor.id, fresh, offset, CARRY_ORIGIN),
        corrected: offset !== moved.offset,
      };
    });
    if (this.#given.some(({ written }) => written !== undefined)) {
      this.doc.commit({ origin: CARRY_ORIGIN });
    }
  }

  /** The anchors the step of the last give() carried, and what it wrote, read once. */
  takeGiven(): Given[] {
    const given = this.#given;
    this.#given = [];
    return given;
  }
}
