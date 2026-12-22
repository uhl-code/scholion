// Keys pressed right after the editor got the focus (M00-11g, ADR-0004). For 200 ms after focus
// ProseMirror takes a caret that arrives at the start of the document for the browser having reset
// the selection, and puts the old one back (prosemirror-view 1.44.3 and 1.45.0, `flush` in
// domobserver.ts). It does not ask whether a key moved the caret there: ↑ or Home that soon after
// focus is lost, in every engine. A key pressed in the editor therefore ends that window.
//
// `handleKeyDown`, not a `keydown` listener: ProseMirror calls it after it has read the selection as
// the key found it, so a reset that came before the key is still undone. Left open: 20 ms after
// focus ProseMirror sets the caret once more (`handlers.focus` in input.ts), and a key that falls
// together with that is still lost.
import { Plugin } from '@tiptap/pm/state';

/** ProseMirror's own record of the last focus: internal, so absent from its types. */
interface FocusRecord {
  readonly input?: { lastFocus?: number };
}

/** Goes before every plugin that handles keys. Without that field it does nothing, and the tests named M00-11g fail. */
export function keysEndFocusWindow(): Plugin {
  return new Plugin({
    props: {
      handleKeyDown: (view) => {
        const { input } = view as unknown as FocusRecord;
        if (input?.lastFocus !== undefined) input.lastFocus = 0;
        return false;
      },
    },
  });
}
