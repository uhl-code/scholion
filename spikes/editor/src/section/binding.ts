// Binds a ProseMirror view to a section stored as one Loro text (M00-11k). Local transactions are
// written step by step once the view has them; every other change of the text – another device, an
// undo, a command elsewhere – arrives as an event and becomes a transaction. Loro 1.21 reports a
// change before the call that made it returns, so the two never drift apart.
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { LoroDoc, LoroText } from 'loro-crdt/web';
import { blockIdsKey } from '../ids.ts';
import { applyDelta, replaceSection } from './read.ts';
import {
  attributesAt,
  isInStep,
  type NameMark,
  markNames,
  offsetAt,
  positionAt,
  readSection,
  type TextDelta,
} from './text.ts';
import { startParagraph, writeTransaction } from './write.ts';

/** A local transaction on its way to Loro. The next one links to it until it is written. */
interface Pending {
  readonly tr: Transaction;
  /** The first paragraph had no line feed in Loro before it (text.ts). */
  readonly bare: boolean;
  earlier: Pending | undefined;
  isWritten: boolean;
}

interface SectionState {
  readonly bare: boolean;
  readonly pending: Pending | undefined;
}

export const sectionKey = new PluginKey<SectionState>('section');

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

const isPending = (state: EditorState): boolean =>
  sectionKey.getState(state)?.pending?.isWritten === false;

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
export function foreignTransaction(
  state: EditorState,
  text: LoroText,
  delta: Parameters<typeof applyDelta>[1],
): Transaction {
  // Its places are those of the text, which does not have the author's change yet.
  if (isPending(state)) throw new Error('a change arrived before one not written yet');
  const wasBare = sectionKey.getState(state)?.bare ?? false;
  let { tr } = state;
  let bare = applyDelta(tr, delta, wasBare, (offset) => attributesAt(text, offset));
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
  return tr.setMeta(sectionKey, { bare }).setMeta('addToHistory', false);
}

/** Commits with this origin are no undo steps (../prose/history.ts). */
const REPAIR = 'sys:ids';

/** Writes the local transactions that `state` has and the text does not. */
export function writePending(
  { doc, text }: SectionSource,
  state: EditorState,
  nameMark: NameMark = markNames(doc),
): void {
  const transactions: Pending[] = [];
  for (let one = sectionKey.getState(state)?.pending; one?.isWritten === false;) {
    transactions.unshift(one);
    one = one.earlier;
  }
  const [first] = transactions;
  if (first?.bare === true) startParagraph(text, first.tr.before, nameMark);
  for (const { tr } of transactions) {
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
  if (!isInStep(text, state.doc, false)) throw new Error('the text is not what the editor shows');
  for (const one of transactions) {
    one.isWritten = true;
    // Or the chain would keep every transaction since the editor opened.
    one.earlier = undefined;
  }
}

export function sectionBinding(source: SectionSource): Plugin<SectionState> {
  const { doc, text, onBroken } = source;
  let isWriting = false;
  let isBroken = false;
  const guard = (run: () => void): void => {
    if (isBroken) return;
    try {
      run();
    } catch (error) {
      isBroken = true;
      if (!onBroken) throw error;
      onBroken(error);
    }
  };
  return new Plugin<SectionState>({
    key: sectionKey,
    state: {
      init: (_, { schema }) => ({
        bare: readSection(schema, text.toDelta()).bare,
        pending: undefined,
      }),
      apply: (tr, state) => {
        const told = tr.getMeta(sectionKey) as { bare: boolean } | undefined;
        if (told) return { bare: told.bare, pending: state.pending };
        if (!tr.docChanged) return state;
        const { bare, pending: earlier } = state;
        return { bare: false, pending: { tr, bare, earlier, isWritten: false } };
      },
    },
    view: (view: EditorView) => {
      const unsubscribe = text.subscribe(({ events }) => {
        if (isWriting) return;
        guard(() => {
          for (const { diff } of events)
            if (diff.type === 'text')
              view.dispatch(foreignTransaction(view.state, text, diff.diff));
        });
      });
      return {
        update: ({ state }, previous) => {
          if (!isPending(state)) return;
          guard(() => {
            source.beforeWrite?.(previous);
            isWriting = true;
            try {
              writePending({ doc, text }, state);
            } finally {
              isWriting = false;
            }
          });
        },
        destroy: unsubscribe,
      };
    },
  });
}
