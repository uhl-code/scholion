// What goes with the steps of undo, for the ledger of sentences (M04).
import { Cursor, type LoroText } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { briefText } from '../document/brief.ts';
import { createProject } from '../document/index.ts';
import { seededEnvironment } from '../testing/environment.ts';
import { must } from '../testing/outline-script.ts';
import { editBriefText } from './brief.ts';
import { CommandLayer } from './command-layer.ts';
import type { Coming, Companion } from './companion.ts';
import { renameProject } from './project.ts';

const opened: { free(): void }[] = [];
afterEach(() => {
  for (const item of opened.splice(0).reverse()) item.free();
});

/** Keeps one place in the question, as the ledger will keep one for each sentence. */
function start(words: string, place: number) {
  const doc = createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(1));
  const text: LoroText = must(briefText(doc, 'question'));
  text.insert(0, words);
  doc.commit();
  let anchor = place;
  const packed: string[] = [];
  const coming: Coming[] = [];
  const unpacked: unknown[] = [];
  const companion: { -readonly [Name in keyof Companion]: Companion[Name] } = {
    pack: (next) => {
      coming.push(next);
      packed.push(text.toString());
      const cursor = text.getCursor(anchor);
      return cursor && { value: { anchor }, cursors: [cursor] };
    },
    unpack: ({ value, cursors }) => {
      const [cursor] = cursors;
      const at = cursor && doc.getCursorPos(Cursor.decode(cursor.encode()))?.offset;
      unpacked.push([value, at]);
      if (at === undefined) return;
      anchor = at;
      doc.getMap('meta').set('anchor', at);
    },
  };
  const layer = new CommandLayer(doc, seededEnvironment(2), companion);
  opened.push(doc, layer);
  const edit = (at: number, remove: string, insert: string, typing?: object): void => {
    const args = { field: 'question', edit: { at, remove, insert } } as const;
    must(layer.run(editBriefText, args, typing ? { typing } : {}));
  };
  return { doc, text, layer, edit, packed, coming, unpacked, companion };
}

describe('a companion of undo', () => {
  it('M01-02b finds its place again with the words that undo and redo bring back', () => {
    const { doc, text, layer, edit, unpacked } = start('Eins. Zwei. Drei.', 6);
    edit(5, ' Zwei.', '');
    edit(0, '', 'Null. ');
    expect(text.toString()).toBe('Null. Eins. Drei.');

    layer.undo();
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'brief.editText' });
    expect(text.toString()).toBe('Eins. Zwei. Drei.');
    expect(unpacked.at(-1)).toEqual([{ anchor: 6 }, 6]);
    expect(doc.getMap('meta').get('anchor')).toBe(6);

    // What the companion writes is no step, and leaves those there are.
    expect(layer.undo()).toEqual({ kind: 'nothing' });
    expect(layer.redo()).toEqual({ kind: 'redone', command: 'brief.editText' });
    expect(layer.redo()).toEqual({ kind: 'redone', command: 'brief.editText' });
    expect(text.toString()).toBe('Null. Eins. Drei.');
    expect(layer.redo()).toEqual({ kind: 'nothing' });
    layer.undo();
    layer.undo();
    expect(text.toString()).toBe('Eins. Zwei. Drei.');
    expect(unpacked.at(-1)).toEqual([expect.anything(), 6]);
  });

  it('M01-02b hears nothing of steps that it gave nothing', () => {
    const { layer, edit, unpacked, companion } = start('ab', 1);
    companion.pack = () => undefined;
    edit(0, '', 'z');
    layer.undo();
    layer.redo();
    expect(unpacked).toEqual([]);
  });

  it('M01-02b is asked once for each step, before anything is written', () => {
    const { layer, edit, packed, coming } = start('ab', 1);
    edit(2, '', 'c', {});
    edit(3, '', 'd', {});
    edit(4, '', 'e', {});
    expect(packed).toEqual(['ab']);
    must(layer.run(renameProject, { title: 'X' }));
    edit(0, '', 'z');
    expect(packed).toEqual(['ab', 'abcde', 'abcde']);
    layer.undo();
    expect(packed.at(-1)).toBe('zabcde');

    // And hears what it is about: the call of a command, or what it gave a step itself.
    const command = 'brief.editText';
    const args = { field: 'question', edit: { at: 2, remove: '', insert: 'c' } };
    expect(coming[0]).toEqual({ kind: 'command', command, args });
    expect(coming.at(-1)).toEqual({ kind: 'undo', command, value: { anchor: 1 } });
    layer.redo();
    expect(coming.at(-1)).toEqual({ kind: 'redo', command, value: { anchor: 1 } });
    layer.redo();
    expect(coming).toHaveLength(5);
  });
});
