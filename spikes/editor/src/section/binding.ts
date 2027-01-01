// Binds a ProseMirror view to a section stored as one Loro text (M00-11k). What every binding needs
// is in ../loro-binding.ts; here is how a change of the text becomes steps, and the other way round.
import {
  type EditorState,
  type Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import type { LoroDoc, LoroEventBatch, LoroText } from 'loro-crdt/web';
import { blockIdsKey } from '../ids.ts';
import { type BindingState, bindingPlugin, type LoroBinding } from '../loro-binding.ts';
import type { Places } from '../undo-steps.ts';
import { applyDelta, replaceSection } from './read.ts';
import { offsetAt, positionAt } from './lines.ts';
import { attributesAt, isInStep, markNames, readSection, type TextDelta } from './text.ts';
import { startParagraph, writeTransaction } from './write.ts';

/** What the editor has to know about the section beside its document. */
interface Told {
  /** The first paragraph has no line feed in Loro before it (text.ts). */
  readonly bare: boolean;
}

export const sectionKey = new PluginKey<BindingState<Told>>('section');

export const isBare = (state: EditorState): boolean =>
  sectionKey.getState(state)?.told.bare ?? false;

/** What Loro told the editor: not the author's change, and never written back. */
export const isForeign = (tr: Transaction): boolean => tr.getMeta(sectionKey) !== undefined;

/**
 * Keeps the caret behind the letters its author typed when another device types at the same place,
 * instead of in the middle of the two; at the start of a paragraph it stays with the paragraph.
 */
function keepCaret(tr: Transaction, { selection }: EditorState): void {
  if (!(selection instanceof TextSelection) || !tr.docChanged) return;
  const { $anchor, $head, empty } = selection;
  const mapped = [$anchor, $head].map(({ pos, parentOffset }, index) => {
    const other = index === 0 ? $head.pos : $anchor.pos;
    const isEnd = empty ? parentOffset > 0 : pos > other;
    return tr.doc.resolve(tr.mapping.map(pos, isEnd ? -1 : 1));
  });
  const [anchor, head] = mapped;
  if (anchor && head) tr.setSelection(TextSelection.between(anchor, head));
}

/** Where a place in the text is after a change of it; what is inserted there comes behind it. */
function offsetAfter(delta: readonly TextDelta[], offset: number): number {
  let place = offset;
  let at = 0;
  for (const { insert, delete: deleted, retain } of delta) {
    if (at >= place) break;
    if (insert !== undefined) {
      at += insert.length;
      place += insert.length;
    } else if (deleted !== undefined) place = Math.max(at, place - deleted);
    else at += retain;
  }
  return place;
}

export interface SectionSource {
  readonly doc: LoroDoc;
  readonly text: LoroText;
  /** Called before a local change is written, while the text still says what `state` says. */
  readonly beforeWrite?: (state: EditorState) => void;
  /**
   * The editor and the text have drifted apart, or drawing or writing failed. The binding does
   * nothing more, and its owner takes care that nobody types what is not stored.
   */
  readonly onBroken?: (error: unknown) => void;
}

/** The transaction for a change of the text that did not come from this editor. */
function readChange(state: EditorState, text: LoroText, { events }: LoroEventBatch): Transaction {
  const [delta = [], ...more] = events.flatMap(({ diff }) =>
    diff.type === 'text' ? [diff.diff] : [],
  );
  const wasBare = isBare(state);
  let { tr } = state;
  let bare =
    more.length > 0
      ? undefined
      : applyDelta(tr, delta, wasBare, (offset) => attributesAt(text, offset));
  // Not in step: Loro told of several changes at once, and the text is ahead of this one.
  if (bare === undefined || !isInStep(text, tr.doc, bare)) {
    ({ tr } = state);
    const section = readSection(state.schema, text.toDelta());
    replaceSection(tr, section.doc);
    ({ bare } = section);
    // Nothing of the old document is left for the caret to go along with.
    const { anchor, head } = state.selection;
    const [from, to] = [anchor, head].map((position) => {
      const offset = offsetAfter(delta, offsetAt(state.doc, position, wasBare));
      return tr.doc.resolve(positionAt(tr.doc, offset, section.bare));
    });
    if (from && to) tr.setSelection(TextSelection.between(from, to));
  } else keepCaret(tr, state);
  return tr.setMeta(sectionKey, { told: { bare } }).setMeta('addToHistory', false);
}

/** Where the undo steps find the selection (../undo-steps.ts). */
export const sectionPlaces = (text: LoroText): Places => ({
  inLoro: (state, position) => ({ text, offset: offsetAt(state.doc, position, isBare(state)) }),
  inEditor: (state, _text, offset) => positionAt(state.doc, offset, isBare(state)),
});

/** Commits with this origin are no undo steps (../prose/history.ts). */
const REPAIR = 'sys:ids';

export function sectionOf({ doc, text, beforeWrite, onBroken }: SectionSource): LoroBinding<Told> {
  const nameMark = markNames(doc);
  return {
    key: sectionKey,
    container: text,
    init: ({ schema }) => ({ bare: readSection(schema, text.toDelta()).bare }),
    afterWrite: { bare: false },
    read: (state, event) => readChange(state, text, event),
    write: (pending, state) => {
      const [first] = pending;
      if (first?.told.bare === true) startParagraph(text, first.tr.before, nameMark);
      for (const { tr } of pending) {
        // An ID the editor gives out is no step of the author's: undo leaves it where it is.
        const isRepair = tr.getMeta(blockIdsKey) === true;
        if (isRepair) {
          doc.commit();
          doc.setNextCommitOrigin(REPAIR);
        }
        writeTransaction(text, tr, nameMark);
        if (isRepair) doc.commit({ origin: REPAIR });
      }
      doc.commit();
      if (!isInStep(text, state.doc, false))
        throw new Error('the text is not what the editor shows');
    },
    beforeWrite,
    onBroken,
  };
}

export const sectionBinding = (source: SectionSource): Plugin => bindingPlugin(sectionOf(source));
