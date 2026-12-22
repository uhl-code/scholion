// Sentence anchors where loro-prosemirror deletes, creates and joins runs of text (M00-11f,
// ADR-0003; the anchors within one run are M00-10d's).
import { startLoro } from '@scholion/spike-crdt';
import { Cursor, type LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { ProseAnchors } from './anchors.ts';
import type { ProseEditor } from './editor.ts';
import {
  caretAfter,
  caretAt,
  closeEditors,
  copyOf,
  mount,
  SECTION,
  section,
  shown,
  sync,
  undo,
  wait,
} from './testing.ts';
import './prose.css';

beforeAll(async () => {
  await startLoro(() => performance.now());
});

afterEach(closeEditors);

const SENTENCES = ['One is first.', 'Two is second.', 'Three is third.'];
const TEXT = SENTENCES.join(' ');

const anchorsOf = (doc: LoroDoc): ProseAnchors => new ProseAnchors(doc, doc.getMap(SECTION).id);

/** Anchors each sentence of the text, whichever paragraphs it is in. */
function anchorAll(anchors: ProseAnchors, { editor }: ProseEditor): void {
  editor.state.doc.descendants((node, position) => {
    for (const sentence of SENTENCES) {
      const at = node.text?.indexOf(sentence) ?? -1;
      if (at >= 0) expect(anchors.set(sentence, position + at, editor.state.doc)).toBe(true);
    }
  });
}

/** For each sentence what its anchor stands on: three characters, or that it stands on none. */
const stands = (anchors: ProseAnchors, { editor }: ProseEditor): string[] =>
  SENTENCES.map((sentence) => {
    const place = anchors.place(sentence, editor.state.doc);
    if (place.kind !== 'alive') return place.kind;
    return editor.state.doc.textBetween(place.position, place.position + 3);
  });

function insertCitation({ editor }: ProseEditor): void {
  editor.commands.insertContent({ type: 'citation', attrs: { refs: [], mode: 'normal' } });
}

const LIVING = ['One', 'Two', 'Thr'];

describe('sentence anchors and runs of text', () => {
  it('M00-11f a citation or Enter in front of a sentence kills its anchor, unless the edit carries it', async () => {
    for (const split of [
      (prose: ProseEditor) => {
        insertCitation(prose);
        return Promise.resolve();
      },
      () => userEvent.keyboard('{Enter}'),
    ]) {
      const doc = section(TEXT);
      const [carried, left] = [anchorsOf(doc), anchorsOf(doc)];
      const prose = await mount(doc, { anchors: carried });
      anchorAll(carried, prose);
      anchorAll(left, prose);
      // Between the second and the third sentence.
      caretAfter(prose, 'second. ');
      await split(prose);
      expect(shown(prose)).toMatch(/^One is first\. Two is second\. (\[citation\]|\|)Three/);
      expect(stands(left, prose)).toEqual(['One', 'Two', 'dead']);
      expect(stands(carried, prose)).toEqual(LIVING);
    }
  });

  it('M00-11f where runs are joined, Loro reports an anchor in the deleted run alive; it counts only in a run the section has', async () => {
    const joined: [LoroDoc, string][] = [
      [section(TEXT), ''],
      [section('One is first.', 'Two is second. Three is third.'), '|'],
    ];
    for (const [doc, border] of joined) {
      const [carried, left] = [anchorsOf(doc), anchorsOf(doc)];
      const prose = await mount(doc, { anchors: carried });
      if (border === '') {
        caretAfter(prose, 'second. ');
        insertCitation(prose);
      }
      anchorAll(carried, prose);
      anchorAll(left, prose);
      // Backspace over the citation, or at the start of the second paragraph.
      if (border === '|') caretAt(prose, 16);
      await userEvent.keyboard('{Backspace}');
      if (border === '') await userEvent.keyboard('{Backspace}');
      expect(shown(prose)).not.toMatch(/\||citation/);
      expect(stands(left, prose)[2]).toBe('lost');
      const bytes = left.bytes('Three is third.');
      if (bytes === undefined) throw new Error('no anchor');
      const reported = doc.getCursorPos(Cursor.decode(bytes));
      if (reported === undefined) throw new Error('Loro finds nothing');
      expect(reported.offset).toBe(border === '' ? 0 : 'Two is second. '.length);
      expect(reported.update).toBeUndefined();
      expect(stands(carried, prose)).toEqual(LIVING);
    }
  });

  it('M00-11f typing around the anchors and formatting them leave them where they are', async () => {
    const doc = section(TEXT);
    const anchors = anchorsOf(doc);
    const prose = await mount(doc, { anchors });
    anchorAll(anchors, prose);
    const before = SENTENCES.map((sentence) => anchors.bytes(sentence));
    caretAfter(prose, 'One is');
    await userEvent.keyboard(' the');
    prose.editor.commands.selectAll();
    prose.editor.commands.setMark('bold');
    expect(stands(anchors, prose)).toEqual(LIVING);
    // Living anchors are not written again.
    expect(SENTENCES.map((sentence) => anchors.bytes(sentence))).toEqual(before);
  });

  it('M00-11f records a gap: a deleted sentence’s anchor can move to the next sentence and kill its anchor, because the binding writes a difference of texts; ProseMirror’s mapping tells', async () => {
    const doc = section(TEXT);
    const [carried, left] = [anchorsOf(doc), anchorsOf(doc)];
    const prose = await mount(doc, { anchors: carried });
    anchorAll(carried, prose);
    anchorAll(left, prose);
    const at = prose.editor.state.doc.textContent.indexOf('Two') + 1;
    prose.editor.commands.deleteRange({ from: at, to: at + 'Two is second. '.length });
    expect(shown(prose)).toBe('One is first. Three is third.');
    // The T of "Two" stays and becomes that of "Three", whose own is deleted.
    expect(stands(left, prose)).toEqual(['One', 'Thr', 'dead']);
    expect(stands(carried, prose)).toEqual(['One', 'lost', 'Thr']);
  });

  it('M00-11f another device finds the sentence behind the citation once the anchors written with it arrive', async () => {
    const doc = section(TEXT);
    const other = copyOf(doc, 2n);
    const [here, there] = [anchorsOf(doc), anchorsOf(other)];
    const prose = await mount(doc, { anchors: here });
    const remote = await mount(other, { anchors: there });
    anchorAll(here, prose);
    for (const sentence of SENTENCES) there.put(sentence, here.bytes(sentence) ?? new Uint8Array());
    caretAfter(prose, 'second. ');
    insertCitation(prose);
    sync(doc, other);
    await wait(1);
    expect(stands(there, remote)).toEqual(['One', 'Two', 'dead']);
    for (const sentence of SENTENCES) there.put(sentence, here.bytes(sentence) ?? new Uint8Array());
    expect(stands(there, remote)).toEqual(LIVING);
  });

  it('M00-11f undo brings a deleted run back as a new one, and Loro moves the cursors a step carries into it', async () => {
    const doc = section('One is first.', 'Two is second. Three is third.');
    const anchors = anchorsOf(doc);
    const prose = await mount(doc, { anchors });
    anchorAll(anchors, prose);
    const manager = prose.history?.manager;
    if (manager === undefined) throw new Error('the editor is not bound');
    const third = 'Three is third.';
    const old = anchors.bytes(third) ?? new Uint8Array();
    // In place of loro-prosemirror's, which carry only the selection.
    let moved: Uint8Array | undefined;
    manager.setOnPush(() => ({ value: null, cursors: [Cursor.decode(old)] }));
    manager.setOnPop((_isUndo, { cursors }) => {
      moved = cursors[0]?.encode();
    });
    caretAt(prose, 16);
    await userEvent.keyboard('{Backspace}');
    expect(stands(anchors, prose)).toEqual(LIVING);
    await undo(prose);
    expect(shown(prose)).toBe('One is first.|Two is second. Three is third.');
    // Neither the anchor from before the join nor the one carried into it is in the new run.
    expect(stands(anchors, prose)[2]).not.toBe('Thr');
    anchors.put(third, old);
    expect(stands(anchors, prose)[2]).toBe('lost');
    if (moved === undefined) throw new Error('nothing popped');
    anchors.put(third, moved);
    expect(stands(anchors, prose)[2]).toBe('Thr');
    expect(Cursor.decode(moved).containerId()).not.toBe(Cursor.decode(old).containerId());
  });

  it('M00-11f records a gap: words another device types behind the place of a new citation end up in front of it', async () => {
    const doc = section(TEXT);
    const other = copyOf(doc, 2n);
    const [prose, remote] = [await mount(doc), await mount(other)];
    caretAfter(prose, 'second. ');
    insertCitation(prose);
    caretAfter(remote, 'is third');
    await userEvent.keyboard(' at last');
    sync(doc, other);
    await wait(1);
    // Not "Three is third at last.": the run they were typed in lost its end (ADR-0004, gap 3).
    expect(shown(prose)).toBe('One is first. Two is second.  at last[citation]Three is third.');
    expect(shown(remote)).toBe(shown(prose));
  });

  it('M00-11f records a gap: words another device types in a paragraph that this one joins to the one before are lost', async () => {
    const doc = section('One is first.', 'Two is second.');
    const other = copyOf(doc, 2n);
    const [prose, remote] = [await mount(doc), await mount(other)];
    caretAt(prose, 16);
    await userEvent.keyboard('{Backspace}');
    caretAfter(remote, 'is second');
    await userEvent.keyboard(' to none');
    sync(doc, other);
    await wait(1);
    // On both devices, without a word to either author.
    expect(shown(prose)).toBe('One is first.Two is second.');
    expect(shown(remote)).toBe(shown(prose));
  });
});
