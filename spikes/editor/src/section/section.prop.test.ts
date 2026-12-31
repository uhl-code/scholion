// M00-11k, ADR-0004 gaps 1 to 3 of the prose editor, as properties: whatever two devices type, join,
// split, delete and format at the same time, both end with the same section, the editors show what
// Loro holds, and no character disappears that nobody deleted.
import * as fc from 'fast-check';
import { toggleMark } from '@tiptap/pm/commands';
import { Fragment, type Node, Slice } from '@tiptap/pm/model';
import { type EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { LoroDoc, UndoManager } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import type { CitationRef } from '../prose/schema.ts';
import { sync } from '../testing/bound-device.ts';
import { Device, schema, shown } from './testing.ts';

const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
const TIMEOUT_MS = RUNS * 60;

const at = fc.nat({ max: 9999 });
const edit = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('type' as const),
      at,
      length: fc.integer({ min: 1, max: 4 }),
    }),
  },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('enter' as const), at }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('join' as const), at }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('delete' as const), at, to: at }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('paste' as const),
      at,
      to: at,
      paragraphs: fc.integer({ min: 1, max: 3 }),
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('cite' as const), at }) },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constantFrom('bold' as const, 'italic' as const), at, to: at }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('drop' as const), at }) },
);
type Edit = typeof edit extends fc.Arbitrary<infer T> ? T : never;
const step = fc.oneof(
  { weight: 5, arbitrary: fc.record({ who: fc.nat({ max: 1 }), edit }) },
  { weight: 1, arbitrary: fc.constant('sync' as const) },
);
const undoStep = fc.oneof(
  { weight: 5, arbitrary: fc.record({ who: fc.nat({ max: 1 }), edit }) },
  { weight: 2, arbitrary: fc.record({ who: fc.nat({ max: 1 }), undo: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant('sync' as const) },
);
const steps = { minLength: 1, maxLength: 24, size: 'max' as const };

/**
 * Letters nobody types twice, so that each can be followed: one from each device's own range. Those
 * from 0x20000 on take two places in the text.
 */
class Letters {
  #next: number;
  readonly deleted: Set<string>;
  typed: string[] = [];
  constructor(first: number, deleted: Set<string>) {
    this.#next = first;
    this.deleted = deleted;
  }
  take(length: number): string {
    let letters = '';
    for (let index = 0; index < length; index += 1) {
      const letter = String.fromCodePoint(this.#next);
      this.#next += 1;
      this.typed.push(letter);
      letters += letter;
    }
    return letters;
  }
}

/** Every letter between two positions; a citation has one in its source. */
const lettersOf = (doc: Node, from = 0, to = doc.content.size): string =>
  doc.textBetween(from, to, '', ({ attrs }) =>
    typeof attrs['tex'] === 'string'
      ? attrs['tex']
      : ((attrs['refs'] as CitationRef[])[0]?.sourceId ?? ''),
  );

/** A place for the caret, which no browser puts inside a character. */
function caretAt({ doc }: EditorState, seed: number): number {
  const { from } = TextSelection.near(doc.resolve(seed % (doc.content.size + 1)));
  const isInside = /^[\uDC00-\uDFFF]/.test(
    doc.textBetween(from, Math.min(from + 1, doc.content.size)),
  );
  return isInside ? from - 1 : from;
}

function transactionFor(state: EditorState, one: Edit, letters: Letters): Transaction | undefined {
  const from = caretAt(state, one.at);
  const { tr } = state;
  tr.setSelection(TextSelection.create(tr.doc, from));
  const to = 'to' in one ? caretAt(state, one.to) : from;
  const [low, high] = from < to ? [from, to] : [to, from];
  const remove = (start: number, end: number): void => {
    for (const letter of lettersOf(state.doc, start, end)) letters.deleted.add(letter);
  };
  const $from = state.doc.resolve(from);
  switch (one.kind) {
    case 'type':
      return tr.insertText(letters.take(one.length), from);
    case 'enter':
      return tr.split(from);
    case 'join': {
      const start = $from.before();
      return start === 0 ? undefined : tr.join(start);
    }
    case 'delete':
      remove(low, high);
      return low === high ? undefined : tr.delete(low, high);
    case 'drop': {
      // The whole paragraph, as a node selection deletes it.
      if (state.doc.childCount === 1) return undefined;
      remove($from.before(), $from.after());
      return tr.delete($from.before(), $from.after());
    }
    case 'paste': {
      remove(low, high);
      const paragraphs = Array.from({ length: one.paragraphs }, () =>
        schema.node('paragraph', null, [schema.text(letters.take(2))]),
      );
      return tr.replaceRange(low, high, new Slice(Fragment.from(paragraphs), 1, 1));
    }
    case 'cite':
      return tr.insert(
        from,
        one.at % 2 === 0
          ? schema.node('citation', { refs: [{ sourceId: letters.take(1) }] })
          : schema.node('mathInline', { tex: letters.take(1) }),
      );
    case 'bold':
    case 'italic': {
      let formatted = undefined as Transaction | undefined;
      const mark = schema.marks[one.kind];
      if (low === high || !mark) return undefined;
      const selected = state.apply(tr.setSelection(TextSelection.create(tr.doc, low, high)));
      toggleMark(mark)(selected, (made) => {
        formatted = made;
      });
      if (!formatted?.docChanged) return undefined;
      const made = state.tr;
      for (const change of formatted.steps) made.step(change);
      return made;
    }
  }
}

/** Every letter of `letters` that nobody deleted stands in the section. */
function expectLetters(doc: Node, letters: readonly Letters[]): void {
  const left = lettersOf(doc);
  for (const { typed, deleted } of letters)
    for (const letter of [...ORIGIN, ...typed])
      if (!deleted.has(letter)) expect(left.includes(letter), `${letter} of ${left}`).toBe(true);
}

/** What stands in the section before either device writes. */
const ORIGIN = ['a', 'b', 'c', 'd', 'e', 'f'];

/** Loro panics in undo after characters that take two places (M00-10d), so there are none then. */
function start(isUndone: boolean): { devices: [Device, Device]; letters: [Letters, Letters] } {
  let seed = 0;
  const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
    bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);
  const origin = new LoroDoc();
  origin.setPeerId(3n);
  const writer = new Device(origin, random);
  writer.dispatch(writer.state.tr.insertText(ORIGIN.join(''), 1));
  writer.dispatch(writer.state.tr.split(4));
  const snapshot = origin.export({ mode: 'snapshot' });
  const device = (peer: bigint): Device => {
    const doc = new LoroDoc();
    doc.setPeerId(peer);
    doc.import(snapshot);
    return new Device(doc, random);
  };
  const deleted = new Set<string>();
  return {
    devices: [device(1n), device(2n)],
    letters: [new Letters(0x4e00, deleted), new Letters(isUndone ? 0x6e00 : 0x20000, deleted)],
  };
}

function check(device: Device, note: string): void {
  device.state.doc.check();
  expect(device.state.doc.toJSON(), note).toEqual(device.stored().toJSON());
}

describe('a section as one Loro text', () => {
  it(
    'M00-11k two devices edit at the same time: the same section on both, and no letter is lost',
    async () => {
      await fc.assert(
        fc.property(fc.array(step, steps), (script) => {
          const { devices, letters } = start(false);
          for (const one of script) {
            if (one === 'sync') {
              sync(...devices);
              for (const device of devices) check(device, 'after a sync');
              continue;
            }
            const device = devices[one.who === 0 ? 0 : 1];
            const tr = transactionFor(device.state, one.edit, letters[one.who === 0 ? 0 : 1]);
            if (tr) device.dispatch(tr);
            check(device, `after ${JSON.stringify(one)}`);
          }
          sync(...devices);
          const [a, b] = devices;
          for (const device of devices) check(device, 'at the end');
          expect(shown(a.state.doc)).toBe(shown(b.state.doc));
          expect(a.state.doc.eq(b.state.doc)).toBe(true);
          expectLetters(a.state.doc, letters);
          const left = lettersOf(a.state.doc);
          for (const letter of letters[0].deleted) expect(left).not.toContain(letter);
          for (const { doc } of devices) doc.free();
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );

  it(
    'M00-11k undo and redo on both devices: the same section on both, and no letter is lost but the author’s own by undo',
    async () => {
      await fc.assert(
        fc.property(fc.array(undoStep, steps), (script) => {
          const { devices, letters } = start(true);
          const managers = devices.map(
            ({ doc }) =>
              new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] }),
          );
          for (const one of script) {
            if (one === 'sync') {
              sync(...devices);
              for (const device of devices) check(device, 'after a sync');
              continue;
            }
            const device = devices[one.who === 0 ? 0 : 1];
            if ('undo' in one) {
              const manager = managers[one.who];
              // It may take back what this device typed; the other's letters have to stay.
              letters[one.who === 0 ? 0 : 1].typed = [];
              if (one.undo) manager?.undo();
              else manager?.redo();
            } else {
              const tr = transactionFor(device.state, one.edit, letters[one.who === 0 ? 0 : 1]);
              if (tr) device.dispatch(tr);
            }
            check(device, `after ${JSON.stringify(one)}`);
          }
          sync(...devices);
          for (const device of devices) check(device, 'at the end');
          expectLetters(devices[0].state.doc, letters);
          expect(devices[0].state.doc.eq(devices[1].state.doc)).toBe(true);
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
