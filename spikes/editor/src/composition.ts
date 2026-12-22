// Compositions – what an input method is still working on: kana before they become kanji, a Korean
// syllable, and on Android every word until the space behind it (M00-11b, ADR-0004). The browser
// holds the composed letters in one text node of the page. Whatever makes ProseMirror draw that node
// again breaks the composition off: the letters stay as they are, and a keyboard that is not told
// sends its whole text once more, which then stands there twice.
//
// `view.composing` does not tell: ProseMirror takes it back at every touch, and on Android after five
// seconds without input, while the browser goes on composing.
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

const composing = new WeakSet<EditorView>();

/**
 * Follows the browser's compositions; `over` runs when one has ended. Keeps the keys the input method
 * uses itself from every keymap.
 */
export function compositionPlugin(over?: (view: EditorView) => void): Plugin {
  const end = (view: EditorView): false => {
    if (composing.delete(view)) over?.(view);
    return false;
  };
  return new Plugin({
    props: {
      handleDOMEvents: {
        compositionstart: (view) => {
          composing.add(view);
          return false;
        },
        compositionend: end,
        blur: end,
        // ProseMirror leaves the keys of a composition alone as long as it knows of one. Here the
        // key itself says so, and says as well when a composition was broken off, which ends it
        // without an event.
        keydown: (view, event) => event.isComposing || end(view),
        input: (view, event) =>
          event instanceof InputEvent && event.isComposing ? false : end(view),
      },
    },
  });
}

/**
 * Ends a running composition and keeps its text, for a command that does not come from the keyboard
 * and cannot wait: a button, a gesture. Losing the focus is the one way in which a page can tell the
 * browser, and through it the input method, to finish. Needs the plugin above in the editor.
 */
export function finishComposition(view: EditorView): void {
  if (!composing.has(view)) return;
  view.dom.blur();
  view.focus();
}

/**
 * Holds back what can wait – the changes of another device – while the editor composes. They must not
 * reach Loro either: the binding would take the difference between Loro and the page for an edit of
 * the author's.
 */
export class CompositionGate {
  #view: EditorView | undefined;
  #waiting: (() => void)[] = [];
  #check: ReturnType<typeof setTimeout> | undefined;

  /**
   * Runs `task` now, or, in order, when the composition is over. The wait has no limit here; M01
   * needs one, since on Android a composition lasts as long as the caret stays in the word.
   */
  run(task: () => void): void {
    this.#waiting.push(task);
    this.#release();
  }

  plugins(): Plugin[] {
    const release = (): void => {
      // ProseMirror reads the last letters, and the binding writes them, right after the event.
      clearTimeout(this.#check);
      this.#check = setTimeout(() => {
        this.#release();
      }, 0);
    };
    return [
      compositionPlugin(release),
      new Plugin({
        view: (view) => {
          this.#view = view;
          return {
            // An editor that closes composes no more; nothing it held back may be lost.
            destroy: () => {
              this.#view = undefined;
              clearTimeout(this.#check);
              this.#release();
            },
          };
        },
      }),
    ];
  }

  #release(): void {
    if (this.#view !== undefined && composing.has(this.#view)) return;
    for (let task = this.#waiting.shift(); task !== undefined; task = this.#waiting.shift()) {
      try {
        task();
      } catch (error) {
        // One that fails must not keep the ones behind it, nor the editor from closing.
        reportError(error);
      }
    }
  }
}
