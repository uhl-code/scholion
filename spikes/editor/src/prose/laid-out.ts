// Which paragraphs the browser may skip (M00-11a). With `content-visibility: auto` alone the arrow
// keys jump over paragraphs that are not laid out – in Firefox to the end of the text –, and in
// Chromium Ctrl+End misses the last one. The paragraphs around the caret and those at both ends
// therefore stay laid out, wherever they are, so that the caret always goes to text that has lines
// (prose.css, ADR-0003).
import { type EditorState, Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** Paragraphs on each side of the caret's: enough for keys that repeat faster than the selection arrives. */
const AROUND = 3;

function laidOut({ doc, selection }: EditorState): DecorationSet {
  const index = selection.$head.index(0);
  const last = doc.childCount - 1;
  const kept: Decoration[] = [];
  doc.forEach((paragraph, pos, at) => {
    if (at === 0 || at === last || Math.abs(at - index) <= AROUND) {
      kept.push(Decoration.node(pos, pos + paragraph.nodeSize, { class: 'prose-laid-out' }));
    }
  });
  return DecorationSet.create(doc, kept);
}

/** Marks the paragraphs the browser must not skip: around the caret, the first and the last. */
export function keepLaidOut(): Plugin {
  return new Plugin({ props: { decorations: laidOut } });
}
