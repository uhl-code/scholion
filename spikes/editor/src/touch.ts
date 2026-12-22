// The block swipe of interaction.md ("Touch gestures"): a finger moving right or left over a block
// indents or outdents it, toward the inline end indenting, so that right-to-left text swipes the
// other way. The gesture starts only after 12 px of clearly horizontal movement and never from the
// screen edge, where the system's back and forward gestures and the sidebar's live; it acts when the
// finger lifts, and only a move that can happen is shown. Only fingers swipe: a pen writes (iPadOS
// Scribble), a mouse selects. No haptic tick: design-system.md keeps haptics to the native shells,
// whose system setting governs them. The editor's `touch-action: pan-y pinch-zoom` (outliner.css)
// keeps vertical scrolling and zooming with the browser and hands horizontal movement to this
// plugin, which the browser would otherwise take as a pan and cancel the pointer.
import { type Command, Plugin, type Selection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { finishComposition } from './composition.ts';
import { findBlock } from './zoom.ts';

/** Horizontal movement before a swipe starts (interaction.md). */
export const SWIPE_START_PX = 12;

/**
 * Starts this close to a screen edge are the system's: Android's back gesture and Safari's and
 * iPadOS's history swipes start at the edge. Whether 24 px is room enough, M00-11d checks.
 */
export const SCREEN_EDGE_PX = 24;

/** Clearly horizontal: at least twice as far across as along, within about 27° of horizontal. */
const HORIZONTAL_RATIO = 2;

export interface SwipeCommands {
  readonly indent: Command;
  readonly outdent: Command;
}

type Direction = 'indent' | 'outdent';

interface Gesture {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly block: HTMLElement;
  phase: 'pending' | 'swiping';
  /** The way the finger points now, judged once per change. */
  judged: Direction | null;
  /** What lifting the finger would do: the judged direction if its command can run. */
  direction: Direction | null;
}

/** Whether a point is within SCREEN_EDGE_PX of the left or right edge of the visible screen. */
function nearScreenEdge(event: PointerEvent, window: Window): boolean {
  const viewport = window.visualViewport;
  const scale = viewport?.scale ?? 1;
  const x = (event.clientX - (viewport?.offsetLeft ?? 0)) * scale;
  const width = (viewport?.width ?? window.innerWidth) * scale;
  return x < SCREEN_EDGE_PX || x > width - SCREEN_EDGE_PX;
}

/**
 * Where a swipe's command runs for the block shown by `element`: on the selection if it touches the
 * block's line, so that a swipe over selected blocks moves them all, otherwise on a caret in the
 * block where the finger went down. Null when the block is gone.
 */
function selectionFor(
  view: EditorView,
  element: HTMLElement,
  point: { left: number; top: number },
): Selection | null {
  const id = element.dataset['blockId'];
  const block = id === undefined ? null : findBlock(view.state.doc, id);
  const line = block?.node.firstChild;
  if (block === null || line === null || line === undefined) return null;
  const lineStart = block.pos + 2;
  const lineEnd = block.pos + line.nodeSize;
  const { selection, doc } = view.state;
  if (selection.to >= lineStart && selection.from <= lineEnd) return selection;
  const at = view.posAtCoords(point)?.pos;
  return TextSelection.create(
    doc,
    at !== undefined && at >= lineStart && at <= lineEnd ? at : lineStart,
  );
}

/** Whether `command` would change anything with `selection`; nothing is dispatched. */
function canRun(view: EditorView, selection: Selection, command: Command): boolean {
  const { state } = view;
  const there = selection.eq(state.selection)
    ? state
    : state.apply(state.tr.setSelection(selection));
  return command(there);
}

/** Runs `command` with `selection`, moving the caret first where it must. */
function run(view: EditorView, selection: Selection, command: Command): void {
  if (!selection.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(selection));
  command(view.state, view.dispatch, view);
}

/** Swipe on a block to indent or outdent it (interaction.md, "Touch gestures"). */
export function swipePlugin(commands: SwipeCommands): Plugin {
  return new Plugin({
    view(view) {
      const dom = view.dom;
      const window = dom.ownerDocument.defaultView;
      let gesture: Gesture | null = null;

      const show = (direction: Direction | null): void => {
        if (gesture === null) return;
        gesture.direction = direction;
        if (direction === null) delete gesture.block.dataset['swipe'];
        else gesture.block.dataset['swipe'] = direction;
      };
      const end = (): void => {
        show(null);
        gesture = null;
      };

      const down = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        // A second finger makes it a pinch or a two-finger gesture, never a swipe.
        if (!event.isPrimary || gesture !== null) {
          end();
          return;
        }
        if (window === null || nearScreenEdge(event, window)) return;
        const block =
          event.target instanceof Element ? event.target.closest('li[data-block-id]') : null;
        if (!(block instanceof HTMLElement) || !dom.contains(block)) return;
        gesture = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          block,
          phase: 'pending',
          judged: null,
          direction: null,
        };
      };

      const move = (event: PointerEvent): void => {
        if (gesture?.pointerId !== event.pointerId) return;
        const across = event.clientX - gesture.x;
        const along = event.clientY - gesture.y;
        if (gesture.phase === 'pending') {
          // After 12 px the direction is clear enough to judge; a finger is never quite level.
          if (Math.hypot(across, along) < SWIPE_START_PX) return;
          if (Math.abs(across) < HORIZONTAL_RATIO * Math.abs(along)) {
            // Diagonal or vertical: a scroll, which the browser has, or a selection.
            gesture = null;
            return;
          }
          gesture.phase = 'swiping';
        }
        if (Math.abs(across) < SWIPE_START_PX) {
          gesture.judged = null;
          show(null);
          return;
        }
        const rtl = window?.getComputedStyle(gesture.block).direction === 'rtl';
        const direction: Direction = across > 0 !== rtl ? 'indent' : 'outdent';
        if (direction === gesture.judged) return;
        gesture.judged = direction;
        // Only a move that can happen is shown: a first child cannot go deeper, a top-level block
        // not further out, and the zoomed block not at all.
        const selection = selectionFor(view, gesture.block, { left: gesture.x, top: gesture.y });
        show(selection !== null && canRun(view, selection, commands[direction]) ? direction : null);
      };

      const up = (event: PointerEvent): void => {
        if (gesture?.pointerId !== event.pointerId) return;
        const { direction, block, x, y } = gesture;
        end();
        if (direction === null) return;
        // Before the selection is taken: ending it may still change the text.
        finishComposition(view);
        const selection = selectionFor(view, block, { left: x, top: y });
        if (selection !== null) run(view, selection, commands[direction]);
      };

      const cancel = (event: PointerEvent): void => {
        if (gesture?.pointerId === event.pointerId) end();
      };

      dom.addEventListener('pointerdown', down);
      dom.addEventListener('pointermove', move);
      dom.addEventListener('pointerup', up);
      dom.addEventListener('pointercancel', cancel);
      return {
        destroy: () => {
          dom.removeEventListener('pointerdown', down);
          dom.removeEventListener('pointermove', move);
          dom.removeEventListener('pointerup', up);
          dom.removeEventListener('pointercancel', cancel);
        },
      };
    },
  });
}
