// M00-11l, ADR-0004 gap 1 of the outliner, as properties: whatever two devices type, indent, move,
// split and join at the same time, undo and redo, both end with the same sketch, and the editors show
// what Loro holds. No block and no letter disappears that nobody took away, and a letter is there
// twice only where both devices took it out of its block.
import * as fc from 'fast-check';
import type { Node } from '@tiptap/pm/model';
import type { Command } from '@tiptap/pm/state';
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { enter, indent, joinBackward, joinForward, moveDown, moveUp, outdent } from '../edits.ts';
import { sync } from '../testing/bound-device.ts';
import { Device, shown } from './testing.ts';
import { isGone } from './tree.ts';

const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
const TIMEOUT_MS = RUNS * 60;

const at = fc.nat({ max: 9999 });
const STRUCTURE = { indent, outdent, moveUp, moveDown } as const;
const SHAPE = { enter, joinBackward, joinForward } as const;
type Name = keyof typeof STRUCTURE | keyof typeof SHAPE;

const typing = {
  weight: 4,
  arbitrary: fc.record({ kind: fc.constant('type' as const), at, offset: at }),
};
const others = [
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('delete' as const), at, offset: at }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('claim' as const), at }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('add' as const), at }) },
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constantFrom(...(Object.keys(STRUCTURE) as (keyof typeof STRUCTURE)[])),
      at,
    }),
  },
];
const shaping = {
  weight: 4,
  arbitrary: fc.record({
    kind: fc.constantFrom(...(Object.keys(SHAPE) as (keyof typeof SHAPE)[])),
    at,
    offset: at,
  }),
};
type Edit =
  | { readonly kind: 'type' | 'delete'; readonly at: number; readonly offset: number }
  | { readonly kind: 'claim' | 'add' | Name; readonly at: number; readonly offset?: number };

const who = fc.nat({ max: 1 });
const script = (edit: fc.Arbitrary<Edit>) =>
  fc.array(
    fc.oneof(
      { weight: 5, arbitrary: fc.record({ who, edit }) },
      { weight: 2, arbitrary: fc.record({ who, undo: fc.boolean() }) },
      { weight: 1, arbitrary: fc.constant('sync' as const) },
    ),
    { minLength: 1, maxLength: 24, size: 'max' as const },
  );

const idsOf = (doc: Node): string[] => {
  const ids: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === 'item') ids.push(String(node.attrs['id']));
    return node.type.name === 'item';
  });
  return ids;
};

const ORIGIN = ['a', 'b', 'c', 'd', 'e'];

/** Every letter with the block it is in; a letter that is there twice, with the last of them. */
function lettersOf(doc: Node): Map<string, string> {
  const letters = new Map<string, string>();
  doc.descendants((node) => {
    if (node.type.name !== 'item') return false;
    for (const letter of Array.from(node.firstChild?.textContent ?? ''))
      letters.set(letter, String(node.attrs['id']));
    return true;
  });
  return letters;
}

/** The blocks that are marked as taken away. They still show while another block is in them. */
function goneOf({ sketch }: Device): Set<string> {
  const gone = new Set<string>();
  for (const [id, node] of sketch.nodes) {
    const found = sketch.tree.getNodeByID(node);
    if (found && isGone(found)) gone.add(id);
  }
  return gone;
}

class Writer {
  readonly device: Device;
  /** Letters and blocks this device made appear or disappear, and letters it took out of a block. */
  readonly made = new Set<string>();
  readonly removed = new Set<string>();
  readonly taken = new Set<string>();
  #next: number;

  constructor(device: Device, first: number) {
    this.device = device;
    this.#next = first;
  }

  /** Runs a change of this device and notes what it did. */
  note(change: () => void): void {
    const before = this.device.state.doc;
    change();
    const after = this.device.state.doc;
    const [was, is] = [lettersOf(before), lettersOf(after)];
    for (const [letter, block] of was) if (is.get(letter) !== block) this.taken.add(letter);
    const [old, now] = [
      new Set([...was.keys(), ...idsOf(before)]),
      new Set([...is.keys(), ...idsOf(after)]),
    ];
    for (const one of old) if (!now.has(one)) this.removed.add(one);
    for (const one of now) if (!old.has(one)) this.made.add(one);
  }

  /**
   * Undoes or redoes a step. That can take back a block this device made while it still shows,
   * because a block of the other device is in it; it then goes with that one.
   */
  rewind(step: 'undo' | 'redo'): void {
    const before = goneOf(this.device);
    this.note(() => this.device.history[step]());
    for (const id of goneOf(this.device))
      if (!before.has(id) && this.made.has(id)) this.removed.add(id);
  }

  edit(one: Edit): void {
    const { device } = this;
    const ids = idsOf(device.state.doc);
    const id = ids[one.at % ids.length] ?? '';
    let text = '';
    device.state.doc.descendants((node) => {
      if (node.attrs['id'] === id) text = node.firstChild?.textContent ?? '';
    });
    const offset = (one.offset ?? 0) % (text.length + 1);
    switch (one.kind) {
      case 'type':
        device.type(id, offset, this.#letter());
        return;
      case 'add':
        // Enter at the end: a new block, and its first letter.
        device.run(id, text.length, enter);
        device.dispatch(device.state.tr.insertText(this.#letter()));
        return;
      case 'delete': {
        if (offset === 0) return;
        device.caret(id, offset);
        const { from } = device.state.selection;
        device.dispatch(device.state.tr.delete(from - 1, from));
        return;
      }
      case 'claim': {
        device.caret(id, 0);
        const position = device.state.selection.$from.before(-1);
        device.dispatch(device.state.tr.setNodeAttribute(position, 'type', 'claim'));
        return;
      }
      default: {
        const command: Command = { ...STRUCTURE, ...SHAPE }[one.kind];
        const place = { enter: offset, joinBackward: 0, joinForward: text.length } as const;
        device.run(id, one.kind in place ? place[one.kind as keyof typeof SHAPE] : 0, command);
      }
    }
  }

  #letter(): string {
    const letter = String.fromCodePoint(this.#next);
    this.#next += 1;
    return letter;
  }
}

function start(): [Writer, Writer] {
  let seed = 0;
  const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
    bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);
  const origin = new LoroDoc();
  origin.setPeerId(3n);
  const writer = new Device(origin, random);
  for (const letter of ORIGIN) {
    const last = idsOf(writer.state.doc).at(-1) ?? '';
    if (letter !== 'a') writer.run(last, 1, enter);
    writer.dispatch(writer.state.tr.insertText(letter));
  }
  writer.run(idsOf(writer.state.doc)[1] ?? '', 0, indent);
  const snapshot = origin.export({ mode: 'snapshot' });
  const device = (peer: bigint, first: number): Writer => {
    const doc = new LoroDoc();
    doc.setPeerId(peer);
    doc.import(snapshot);
    return new Writer(new Device(doc, random), first);
  };
  return [device(1n, 0x4e00), device(2n, 0x6e00)];
}

function check({ device }: Writer, note: string): void {
  device.state.doc.check();
  expect(device.state.doc.toJSON(), note).toEqual(device.stored().toJSON());
}

type Steps = ReturnType<typeof script> extends fc.Arbitrary<infer T> ? T : never;

/** Found by the nightly run of 2027-01-01: undo on both sides of a new block the other one used. */
const BOTH_UNDO: Steps = [
  { who: 0, edit: { kind: 'enter', at: 1, offset: 0 } },
  'sync',
  { who: 1, edit: { kind: 'indent', at: 2 } },
  'sync',
  { who: 1, undo: true },
  { who: 0, undo: true },
  'sync',
];

function run(steps: Steps): void {
  const writers = start();
  const [a, b] = writers;
  const origin = a.device.state.doc;
  for (const one of steps) {
    if (one === 'sync') sync(a.device, b.device);
    else {
      const writer = writers[one.who === 0 ? 0 : 1];
      if ('undo' in one) writer.rewind(one.undo ? 'undo' : 'redo');
      else
        writer.note(() => {
          writer.edit(one.edit);
        });
    }
    for (const writer of writers) check(writer, `after ${JSON.stringify(one)}`);
  }
  sync(a.device, b.device);
  for (const writer of writers) check(writer, 'at the end');
  expect(shown(a.device.state.doc)).toBe(shown(b.device.state.doc));
  expect(a.device.state.doc.eq(b.device.state.doc)).toBe(true);
  const merged = a.device.state.doc;
  const ids = idsOf(merged);
  expect(new Set(ids).size, 'IDs').toBe(ids.length);
  const left = Array.from(merged.textContent);
  const there = new Set([...ids, ...left]);
  const made = [...lettersOf(origin).keys(), ...idsOf(origin), ...a.made, ...b.made];
  for (const one of made)
    if (!a.removed.has(one) && !b.removed.has(one)) expect(there, `${one} is lost`).toContain(one);
  for (const one of there) expect(made, `${one} from nowhere`).toContain(one);
  const twice = left.filter((letter, index) => left.indexOf(letter) !== index);
  for (const letter of twice)
    expect(a.taken.has(letter) && b.taken.has(letter), `${letter} is there twice`).toBe(true);
}

describe('a sketch as a Loro tree', () => {
  it(
    'M00-11l two devices type, delete, add, indent, move, undo and redo at the same time: the same sketch on both, nothing lost',
    async () => {
      await fc.assert(fc.property(script(fc.oneof(typing, ...others)), run), { numRuns: RUNS });
    },
    TIMEOUT_MS,
  );

  it(
    'M00-11l they also split and join blocks: the same sketch on both, nothing lost',
    async () => {
      await fc.assert(fc.property(script(fc.oneof(typing, shaping, ...others)), run), {
        numRuns: RUNS,
        examples: [[BOTH_UNDO]],
      });
    },
    TIMEOUT_MS,
  );
});
