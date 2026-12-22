// The keyboard accessory bar of interaction.md ("Mobile keyboard accessory bar"): above the
// on-screen keyboard while editing, the structural commands that a phone has no keys for. The
// spike has those of the sketch it can run: Indent, Outdent, Undo, Redo, Move up, Move down and
// Hide keyboard (`/` and `@` come with the slash menu and the source picker in M01).
//
// No browser says whether an on-screen keyboard is open. The bar shows while the editor has focus
// and the last pointer was a finger or a pen, or, before any pointer, on a device whose primary
// pointer is coarse; a laptop with a mouse never sees it. It sits on the bottom edge of the visual
// viewport, which the keyboard shrinks in Safari and, by default, in Chrome for Android, while
// fixed elements stay at the bottom of the layout viewport behind the keyboard.
import type { Editor } from '@tiptap/core';
import type { Command } from '@tiptap/pm/state';
import { finishComposition } from './composition.ts';
import type { SketchLabels } from './item-view.ts';

export interface AccessoryCommands {
  readonly indent: Command;
  readonly outdent: Command;
  readonly undo: Command;
  readonly redo: Command;
  readonly moveUp: Command;
  readonly moveDown: Command;
}

type Action = keyof AccessoryCommands | 'hideKeyboard';

/** The order of interaction.md, without `/` and `@`. */
const ACTIONS: readonly Action[] = [
  'indent',
  'outdent',
  'undo',
  'redo',
  'moveUp',
  'moveDown',
  'hideKeyboard',
];

/** What the buttons show; their names come from the labels. Mirrored in right-to-left text by CSS. */
const GLYPHS: Readonly<Record<Action, string>> = {
  indent: '⇥',
  outdent: '⇤',
  undo: '↶',
  redo: '↷',
  moveUp: '↑',
  moveDown: '↓',
  hideKeyboard: '⌄',
};

/** Room kept between the caret's line and the bar when ProseMirror scrolls the caret into view. */
const CARET_GAP_PX = 8;

/** ProseMirror's own margin around the caret when it scrolls. */
const SCROLL_MARGIN_PX = 5;

export interface AccessoryBar {
  readonly element: HTMLElement;
  destroy(): void;
}

export function createAccessoryBar(
  editor: Editor,
  commands: AccessoryCommands,
  labels: SketchLabels,
): AccessoryBar {
  const view = editor.view;
  const document = view.dom.ownerDocument;
  const window = document.defaultView;
  const bar = document.createElement('div');
  bar.className = 'sketch-accessory';
  bar.setAttribute('role', 'toolbar');
  bar.ariaLabel = labels.accessory;
  bar.hidden = true;

  const buttons = new Map<Action, HTMLButtonElement>();
  for (const action of ACTIONS) {
    const button = document.createElement('button');
    button.type = 'button';
    // The editor keeps the focus, and with it the keyboard; keys have their own shortcuts.
    button.tabIndex = -1;
    button.ariaLabel = labels[action];
    button.dataset['action'] = action;
    const glyph = document.createElement('span');
    glyph.ariaHidden = 'true';
    glyph.textContent = GLYPHS[action];
    button.append(glyph);
    buttons.set(action, button);
    bar.append(button);
  }

  // A button that took the focus would close the keyboard; pointers press it without focusing it.
  bar.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  bar.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    const action = [...buttons].find(([, candidate]) => candidate === button)?.[0];
    if (action === undefined || button === null || button.disabled) return;
    if (action === 'hideKeyboard') {
      view.dom.blur();
      return;
    }
    // On Android the word just typed is a composition until a space follows.
    finishComposition(view);
    commands[action](view.state, view.dispatch, view);
    view.focus();
  });

  const updateButtons = (): void => {
    for (const [action, button] of buttons) {
      if (action !== 'hideKeyboard') button.disabled = !commands[action](view.state);
    }
  };

  let touch = window?.matchMedia('(pointer: coarse)').matches ?? false;
  let shown = false;
  let lifted = 0;

  /** The caret and lift last scrolled for, so that a caret no scroll can free is tried once. */
  let revealed: { readonly head: number; readonly lifted: number } | null = null;

  /**
   * Brings the caret's line above the bar where the bar covers it: showing or lifting the bar
   * scrolls nothing, a tap moves the caret without ProseMirror scrolling, and a browser scrolling
   * the caret into view itself does not know the bar. After layout, so that both are measured
   * where they are.
   */
  const reveal = (): void => {
    window?.requestAnimationFrame(() => {
      if (!shown || !editor.isFocused) return;
      const { head } = view.state.selection;
      if (revealed?.head === head && revealed.lifted === lifted) return;
      const covered =
        view.coordsAtPos(head, 1).bottom - (bar.getBoundingClientRect().top - CARET_GAP_PX);
      if (covered <= 0) return;
      revealed = { head, lifted };
      // The page, not ProseMirror's scrollIntoView, which Chromium skipped after a tap (M00-11c).
      window.scrollBy(0, covered);
    });
  };

  /** Lifts the bar by what covers the bottom of the layout viewport: the on-screen keyboard. */
  const place = (): void => {
    const viewport = window?.visualViewport;
    if (window === null || viewport === null || viewport === undefined) return;
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    bar.style.transform = covered > 0 ? `translateY(${String(-covered)}px)` : '';
    if (Math.abs(covered - lifted) >= 1) {
      lifted = covered;
      reveal();
    }
  };

  const update = (): void => {
    const show = touch && editor.isFocused;
    if (show === shown) {
      if (show) {
        updateButtons();
        reveal();
      }
      return;
    }
    shown = show;
    bar.hidden = !show;
    // Room below the sketch, so that its last lines can scroll above the bar.
    bar.parentElement?.toggleAttribute('data-accessory-bar', show);
    if (show) {
      updateButtons();
      place();
    }
    // ProseMirror scrolls the caret into the visual viewport, whose bottom the bar covers: once the
    // caret comes closer to the bottom than the threshold, and then by the margin. The page's scroll
    // padding tells the browser the same (accessibility.md: as high as the overlay).
    const bottom = show ? bar.offsetHeight + CARET_GAP_PX : SCROLL_MARGIN_PX;
    const scrollMargin = {
      top: SCROLL_MARGIN_PX,
      right: SCROLL_MARGIN_PX,
      bottom,
      left: SCROLL_MARGIN_PX,
    };
    const scrollThreshold = { top: 0, right: 0, bottom: show ? bottom : 0, left: 0 };
    editor.setOptions({
      editorProps: { ...editor.options.editorProps, scrollMargin, scrollThreshold },
    });
    document.documentElement.style.scrollPaddingBlockEnd = show ? `${String(bottom)}px` : '';
    revealed = null;
    if (show) reveal();
  };

  const pointer = (event: PointerEvent): void => {
    touch = event.pointerType === 'touch' || event.pointerType === 'pen';
    update();
  };
  document.addEventListener('pointerdown', pointer, { capture: true, passive: true });
  window?.visualViewport?.addEventListener('resize', place);
  window?.visualViewport?.addEventListener('scroll', place);
  editor.on('focus', update);
  editor.on('blur', update);
  editor.on('transaction', update);

  return {
    element: bar,
    destroy: () => {
      // A scroll to the caret may still wait for its frame (`reveal`).
      shown = false;
      document.removeEventListener('pointerdown', pointer, { capture: true });
      window?.visualViewport?.removeEventListener('resize', place);
      window?.visualViewport?.removeEventListener('scroll', place);
      editor.off('focus', update);
      editor.off('blur', update);
      editor.off('transaction', update);
      document.documentElement.style.scrollPaddingBlockEnd = '';
      bar.remove();
    },
  };
}
