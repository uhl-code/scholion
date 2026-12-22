// Scripts for the sentence-anchor property (M00-10d): a base text with its sentences' anchors that a
// third device wrote, two devices that start from it, and random steps for either. A step holds
// plain numbers; they become positions only when the step runs, against the text that device sees
// then, always at the boundary of a code point.
import * as fc from 'fast-check';
import { LoroDoc, type LoroText } from 'loro-crdt';
import { Anchors, LEDGER_ORIGIN, type SentenceId, type Written } from '../anchors.ts';
import { History } from '../history.ts';
import { codePoints } from './anchor-oracle.ts';

export type Device = 'a' | 'b';

/** The marks of the prose schema and how they grow at their edge (doc.ts, TEXT_STYLES). */
const STYLES = {
  em: { expand: 'after' },
  strong: { expand: 'after' },
  link: { expand: 'none' },
} as const;
type Style = keyof typeof STYLES;

const pick = fc.nat({ max: 999 });
const device = fc.constantFrom<Device>('a', 'b');
const length = (max: number): fc.Arbitrary<number> => fc.integer({ min: 1, max });

export type Step =
  | { readonly kind: 'type'; readonly device: Device; readonly at: number; readonly length: number }
  | {
      readonly kind: 'delete';
      readonly device: Device;
      readonly at: number;
      readonly length: number;
    }
  | {
      readonly kind: 'replace';
      readonly device: Device;
      readonly at: number;
      readonly length: number;
      readonly insert: number;
    }
  | {
      readonly kind: 'paste';
      readonly device: Device;
      readonly at: number;
      readonly sentences: readonly number[];
    }
  | {
      readonly kind: 'mark';
      readonly device: Device;
      readonly at: number;
      readonly length: number;
      readonly style: Style;
      readonly remove: boolean;
    }
  | { readonly kind: 'anchor'; readonly device: Device; readonly at: number }
  | { readonly kind: 'reanchor'; readonly device: Device }
  | { readonly kind: 'undo' | 'redo'; readonly device: Device; readonly times: number }
  | { readonly kind: 'sync'; readonly from: Device; readonly both: boolean }
  | { readonly kind: 'reload'; readonly device: Device };

const sentences = fc.array(fc.integer({ min: 2, max: 10 }), { minLength: 1, maxLength: 3 });

export const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ kind: fc.constant('type'), device, at: pick, length: length(6) }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('delete'), device, at: pick, length: length(12) }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('replace'),
      device,
      at: pick,
      length: length(8),
      insert: length(6),
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('paste'), device, at: pick, sentences }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('mark'),
      device,
      at: pick,
      length: length(15),
      style: fc.constantFrom<Style>('em', 'strong', 'link'),
      remove: fc.boolean(),
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('anchor'), device, at: pick }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('reanchor'), device }) },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('undo'), device, times: length(4) }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant('redo'), device, times: length(4) }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('sync'), from: device, both: fc.boolean() }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('reload'), device }) },
);

/** The base text: the lengths of its sentences, each with an anchor at its start. */
export const baseText = fc.array(fc.integer({ min: 2, max: 10 }), { minLength: 1, maxLength: 4 });

/**
 * Characters never typed before in a run. With `astral`, one in four lies outside the BMP, so that
 * offsets in UTF-16 code units and surrogate pairs are tried too.
 */
export class Fresh {
  readonly astral: boolean;
  #count = 0;

  constructor(astral: boolean) {
    this.astral = astral;
  }

  take(count: number): string {
    let text = '';
    for (let i = 0; i < count; i++, this.#count++) {
      const outside = this.astral && this.#count % 4 === 3;
      text += String.fromCodePoint(outside ? 0x2_0000 + this.#count : 0x4e00 + this.#count);
    }
    return text;
  }
}

const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';

/** Sentence IDs that never repeat in a run. */
export class SentenceIds {
  #count = 0;

  next(): SentenceId {
    let suffix = '';
    for (let rest = this.#count++, digit = 0; digit < 8; digit++, rest = Math.floor(rest / 32)) {
      suffix = (CROCKFORD[rest % 32] ?? '0') + suffix;
    }
    return `snt-${suffix}`;
  }
}

/** The character `n` (modulo their number, or one more with `end`) as a UTF-16 offset. */
export function placeAt(text: string, n: number, end: boolean): number | undefined {
  const points = codePoints(text);
  const count = points.length + (end ? 1 : 0);
  if (count === 0) return undefined;
  return points[n % count]?.offset ?? text.length;
}

/** Up to `length` characters from character `n`, in UTF-16 code units. */
export function spanAt(
  text: string,
  n: number,
  length: number,
): { readonly start: number; readonly end: number } | undefined {
  const points = codePoints(text);
  if (points.length === 0) return undefined;
  const first = n % points.length;
  const start = points[first]?.offset ?? 0;
  const end = points[first + length]?.offset ?? text.length;
  return { start, end };
}

/** One block of prose: its document and its text. */
export interface Block {
  readonly doc: LoroDoc;
  readonly text: LoroText;
}

function blockOf(doc: LoroDoc): Block {
  doc.configTextStyle(STYLES);
  return { doc, text: doc.getText('text') };
}

/** One device: its document, the ledger's anchors, and its undo stack, which carries them. */
export class Replica {
  readonly name: Device;
  readonly peer: bigint;
  block: Block;
  anchors: Anchors;
  history: History<Block>;
  /** Whether an import changed the document since this device's last command. */
  importedSinceCommand = false;

  constructor(name: Device, peer: bigint, snapshot: Uint8Array) {
    this.name = name;
    this.peer = peer;
    this.block = this.#open(snapshot);
    this.anchors = new Anchors(this.block.doc, this.block.text);
    this.history = new History(this.block, this.anchors);
  }

  get text(): string {
    return this.block.text.toString();
  }

  #open(snapshot: Uint8Array): Block {
    const doc = LoroDoc.fromSnapshot(snapshot);
    doc.setPeerId(this.peer);
    return blockOf(doc);
  }

  /** Runs a text command as one undo step, with the origin a command of packages/core will have. */
  command(name: string, edit: (text: LoroText) => void): void {
    this.importedSinceCommand = false;
    this.history.run(({ doc, text }) => {
      edit(text);
      doc.commit({ origin: `cmd:text.${name}` });
    });
  }

  /** Writes to the ledger in a commit the undo stack ignores, as the ledger's commit will. */
  ledger(write: (anchors: Anchors) => readonly (Written | undefined)[]): Written[] {
    const written = write(this.anchors).filter((item) => item !== undefined);
    if (written.length > 0) this.block.doc.commit({ origin: LEDGER_ORIGIN });
    return written;
  }

  /** Imports what `from` has and this device lacks; returns whether anything arrived. */
  importFrom(from: Replica): boolean {
    const before = JSON.stringify(this.block.doc.oplogFrontiers());
    this.block.doc.import(
      from.block.doc.export({ mode: 'update', from: this.block.doc.oplogVersion() }),
    );
    const changed = JSON.stringify(this.block.doc.oplogFrontiers()) !== before;
    if (changed) this.importedSinceCommand = true;
    return changed;
  }

  /** Closes the document and opens it again from a snapshot, as after a restart: a new undo stack. */
  reload(): void {
    const snapshot = this.block.doc.export({ mode: 'snapshot' });
    this.free();
    this.block = this.#open(snapshot);
    this.anchors = new Anchors(this.block.doc, this.block.text);
    this.history = new History(this.block, this.anchors);
    this.importedSinceCommand = false;
  }

  free(): void {
    this.history.free();
    this.block.doc.free();
  }
}

export interface Replicas {
  readonly a: Replica;
  readonly b: Replica;
  /** The base text and the anchors written into it. */
  readonly text: string;
  readonly written: readonly Written[];
}

/** A third device writes the base text and its anchors; both devices open its snapshot. */
export function startReplicas(
  base: readonly number[],
  swap: boolean,
  fresh: Fresh,
  ids: SentenceIds,
): Replicas {
  const origin = blockOf(new LoroDoc());
  origin.doc.setPeerId(3n);
  const starts: number[] = [];
  for (const sentence of base) {
    starts.push(origin.text.length);
    origin.text.insert(origin.text.length, fresh.take(sentence));
  }
  origin.doc.commit({ origin: 'cmd:text.insert' });
  const anchors = new Anchors(origin.doc, origin.text);
  const written = starts.flatMap((start) => anchors.set(ids.next(), start) ?? []);
  origin.doc.commit({ origin: LEDGER_ORIGIN });
  const text = origin.text.toString();
  const snapshot = origin.doc.export({ mode: 'snapshot' });
  origin.doc.free();
  return {
    a: new Replica('a', swap ? 2n : 1n, snapshot),
    b: new Replica('b', swap ? 1n : 2n, snapshot),
    text,
    written,
  };
}
