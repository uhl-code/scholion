// Which lines a change touched, and where they stood before (M00-11m).
import { setBlockType } from '@tiptap/pm/commands';
import { Node, NodeRange } from '@tiptap/pm/model';
import { EditorState, Plugin, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it, vi } from 'vitest';
import { blockPlugins } from './blocks.ts';
import { at, both, bytesOf, devices, node, type, valuesOf } from './blocks-testing.ts';
import { changesOf } from './changes.ts';

const QUOTE = { type: 'blockquote', id: 'par-0000000q' };
const long = 'x'.repeat(50_000);

describe('the lines of a change', () => {
  /** The words of each, and what stood there before. */
  const told = (tr: Transaction): (readonly [string, string | undefined])[] =>
    changesOf(tr).lines.map(({ pos, offset, old }) => {
      const before = old === undefined ? undefined : tr.before.nodeAt(old)?.textContent;
      const text = tr.doc.textBetween(0, pos, '\n') + '\n';
      expect(offset === 0 ? 1 : text.length).toBe(offset + (offset === 0 ? 1 : 0));
      return [tr.doc.nodeAt(pos)?.textContent ?? '', before] as const;
    });

  it('M00-11m are those from its first place to its last, and the one behind', () => {
    const [a] = devices('one', 'two', 'three', 'four', 'five');
    const { tr } = a.state;
    tr.insertText('X', at(a, 'three') + 1);
    expect(told(tr)).toEqual([['four', 'four']]);
    tr.split(at(a, 'two') + 1);
    // Asked again, it knows what came on top.
    expect(new Map(told(tr))).toEqual(
      new Map([
        ['four', 'four'],
        ['wo', undefined],
        ['tXhree', 'three'],
      ]),
    );
    tr.delete(at(a, 'two') - 1, at(a, 'two') + 2);
    expect(new Map(told(tr)).get('tXhree')).toBe('three');
  });
});

describe('a change of several steps', () => {
  const text = (words: string): Node => node('paragraph').schema.text(words);
  /** A paragraph with an ID, so that nobody has to write it again to give it one. */
  const plain = (words: string, id: string): Node =>
    node('paragraph').create({ id: `par-0000000${id}` }, text(words));

  it('M00-11m is written as it ends', () => {
    const [a, b] = devices('one', ['two', { in: [QUOTE] }], 'three');
    const from = at(a, 'two') - 2;
    const { tr } = a.state;
    tr.delete(from, from + 7).insert(from, plain('new', 'n'));
    tr.setNodeMarkup(from, node('minorHeading'), { id: 'par-0000000n' });
    tr.insert(0, plain('zero', 'z'));
    a.dispatch(tr);
    expect(both(a, b)).toBe('zero | one | minorHeading:new | three');
  });

  it('M00-11m that takes a quote away and brings it back leaves its new line in it', () => {
    const [a, b] = devices('one', ['two', { in: [QUOTE] }], 'three');
    const from = at(a, 'two') - 2;
    const { tr } = a.state;
    tr.delete(from, from + 7).insert(from, plain('two', '2'));
    const $line = tr.doc.resolve(from + 1);
    tr.wrap(new NodeRange($line, $line, 0), [
      { type: node('blockquote'), attrs: { id: QUOTE.id } },
    ]);
    expect(tr.doc.eq(a.state.doc)).toBe(true);
    tr.insert(0, plain('zero', 'z'));
    a.dispatch(tr);
    expect(both(a, b)).toBe('zero | one | blockquote(two) | three');
  });

  it('M00-11m is not read again for each line that stands in something not shown', () => {
    const [a] = devices([200, { id: '', in: [null] }], 'one');
    const reads = vi.spyOn(Node.prototype, 'nodesBetween');
    // One step for each of them.
    a.run(setBlockType(node('minorHeading')), 2, a.state.doc.firstChild?.content.size);
    // Not as often as there are lines times steps.
    expect(reads.mock.calls.length).toBeLessThan((200 * 200) / 4);
    reads.mockRestore();
    const values = valuesOf(a).filter(({ type: kind }) => kind === 'minorHeading');
    expect(values.map(({ in: place }) => place)).toEqual(Array(200).fill([null]));
  });
});

describe('a line beside a change', () => {
  it('M00-11m is not written again for a letter in front of it', () => {
    const [a, b] = devices('one', ['two', { future: long }], 'three');
    for (const text of ['one', 'two', 'three'])
      expect(
        bytesOf(a, () => {
          type(a, text, 'my ');
        }),
      ).toBeLessThan(300);
    expect(both(a, b)).toBe('my one | my two | my three');
  });

  it('M00-11m that is now first in a theorem says of it what was shown, also from inside a quote', () => {
    const theorem = { type: 'theorem', id: 'thm-00000001', kind: 'lemma' };
    const [a, b] = devices(
      ['one', { in: [theorem] }],
      ['two', { in: [{ ...theorem, kind: 'proof' }, QUOTE] }],
    );
    a.dispatch(a.state.tr.delete(1, 6));
    both(a, b);
    expect(b.state.doc.firstChild?.attrs['kind']).toBe('lemma');
  });

  it('M00-11m keeps what it weighs when it becomes a heading while others move it', () => {
    const [a] = devices('one', ['two', { future: long }]);
    const first = new Plugin({
      appendTransaction: (_made, _old, { tr }) =>
        tr.doc.childCount === 2 ? tr.insert(0, node('paragraph').create()) : null,
    });
    const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array => crypto.getRandomValues(bytes);
    const state = EditorState.create({
      doc: a.state.doc,
      plugins: [first, ...blockPlugins(random)],
    });
    const tr = state.tr.setNodeMarkup(5, node('minorHeading'));
    const { doc } = state.applyTransaction(tr).state;
    const weights = doc.children.map(({ attrs }) => attrs['weight'] !== null);
    expect(doc.lastChild?.type.name).toBe('minorHeading');
    expect(weights.at(-1)).toBe(true);
    expect(weights.filter(Boolean)).toHaveLength(1);
  });
});
