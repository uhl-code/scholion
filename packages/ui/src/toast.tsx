import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button } from 'react-aria-components/Button';
import { PRESS } from './button-look.ts';
import { classes } from './classes.ts';
import { beginRegionAt, leaveRegion, REGION } from './regions.ts';
import { useSwipeDown } from './swipe.ts';
import { isZoomed, useIsZoomed } from './zoom.ts';

/** How long one stays, from when it came or from when the pointer or the focus has left it. */
const VISIBLE_MS = 8000;
/** Its distance to the lower edge of what shows of the window, and to what it leaves free. */
const EDGE = 16;
/** Room for the focus ring of what is above it. */
const RING = 8;

interface ToastContents {
  /** One or two short sentences. */
  readonly message: string;
  /** At most one, which has to be possible elsewhere as well: the toast goes by itself. */
  readonly action?: {
    /** A verb that says what happens: “Undo”, “Try again”. */
    readonly label: string;
    /** Called once the focus is back where it was, so that it can go elsewhere from there. */
    readonly onPress: () => void;
  };
}

interface Shown extends ToastContents {
  readonly id: number;
}

// The window has one place for a toast, and a toast often outlives whoever shows it, such as a
// dialog that closes.
let current: Shown | undefined;
/** Whether the pointer or the focus is on the current one. */
let isInUse = false;
/** What came in the meantime: nobody is to press what was something else a moment ago. */
let next: Shown | undefined;
let shown = 0;
const listeners = new Set<() => void>();

function change(toast: Shown | undefined): void {
  current = toast;
  isInUse = false;
  next = undefined;
  for (const tell of listeners) tell();
}

/** What has been waiting for its end comes in its place. */
export const closeToast = () => {
  change(next);
};

function noteUse(isUsed: boolean): void {
  isInUse = isUsed;
  if (!isUsed && next !== undefined) closeToast();
}

/**
 * Says what an action did when it can be undone, has failed, or left nothing else to see of it
 * (docs/ux/components.md#toast), in the place of whatever another toast says. Whoever removes what
 * has the focus gives it to a neighbour first, or the toast has nowhere to lead back to.
 */
export function showToast(contents: ToastContents): void {
  shown += 1;
  const toast = { ...contents, id: shown };
  if (current !== undefined && isInUse) next = toast;
  else change(toast);
}

/** Marks what a toast leaves free, such as the actions of a dialog. */
export const KEPT_FREE = { 'data-kept-free': '' } as const;

const SURFACE = classes(
  // Wider with a larger text.
  'flex max-w-120 min-h-10 flex-wrap items-center justify-end rounded-popover border border-transparent bg-ink text-vellum shadow-popover pointer-coarse:min-h-12',
  // In an enlarged page, or with large text in a low window, there may not be room for all of it.
  'max-h-[calc(var(--toast-height,100dvh)-32px)] overflow-auto',
  // Where the message has the focus: inside, because `lapis` hardly shows on `ink`.
  'focus-visible:-outline-offset-4 focus-visible:outline-vellum',
  // The browser would draw the text on a plate of the text's own colour.
  'forced-colors:forced-color-adjust-none',
);

const ACTION = classes(
  // The border of the surface, which is wider in high contrast, belongs to the distance.
  'my-(--inset) me-(--inset) [--inset:calc(4px-var(--border-width-default))] pointer-coarse:[--inset:calc(2px-var(--border-width-default))]',
  'min-h-8 max-w-full rounded-chip px-3 py-1 font-medium wrap-anywhere pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:rounded-button',
  // `ink` with the colour of the label over it, at rest as on a filled button under the pointer:
  // a finger never sees the pointer's, and would take the label for more of the message.
  'bg-filled-hover data-hovered:bg-filled-pressed data-pressed:bg-filled-pressed',
  // The ring too, because `lapis` hardly shows on `ink`.
  'data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-vellum',
  // There that would cover the label.
  'forced-colors:bg-transparent! forced-colors:data-hovered:underline forced-colors:data-pressed:underline',
  'forced-colors:not-data-focus-visible:outline forced-colors:not-data-focus-visible:-outline-offset-1 forced-colors:not-data-focus-visible:outline-vellum',
  PRESS,
);

/** What there is to see, also for the gallery, which holds some open. */
export function ToastSurface({ message, action }: ToastContents) {
  const text = useId();
  return (
    <div
      className={SURFACE}
      // Without an action F6 leads to the message itself.
      {...(action === undefined ? { role: 'group', 'aria-labelledby': text } : {})}
    >
      {/* The action goes below it only where hardly a word would fit beside the action. */}
      <span
        id={text}
        className={classes(
          'flex-1 px-4 py-[calc(9px-var(--border-width-default))] text-balance wrap-break-word',
          action === undefined ? 'min-w-0' : 'min-w-[min(8rem,var(--toast-width,8rem))]',
        )}
      >
        {message}
      </span>
      {action !== undefined && (
        <Button
          className={ACTION}
          aria-describedby={text}
          // A press leaves the focus where it is, and with it the keyboard of a phone on the screen.
          preventFocusOnPress
          onPress={action.onPress}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}

/**
 * Keeps the place of the toasts in the part of the window that shows: above an on-screen keyboard,
 * and within what two fingers have enlarged. It leaves free what asks for it, and as long as it is
 * there, the page scrolls whatever gets the focus to above it.
 */
function keepInView(place: HTMLElement): () => void {
  const view = window.visualViewport;
  const { documentElement: root } = document;
  const { style } = place;
  const px = (length: number) => `${String(length)}px`;
  const move = () => {
    style.marginBottom = '';
    let covered = 0;
    if (view) {
      const zoomed = isZoomed();
      // Left and right in every language, like the offset that the browser gives.
      style.left = zoomed ? px(view.offsetLeft) : '';
      style.right = zoomed ? 'auto' : '';
      style.width = zoomed ? px(view.width) : '';
      style.setProperty('--toast-width', zoomed ? px(view.width - 3 * EDGE) : '');
      style.setProperty('--toast-height', px(view.height));
      // From the place itself: browsers do not agree on the height of a window with a keyboard.
      covered = place.getBoundingClientRect().bottom + EDGE - (view.offsetTop + view.height);
    }
    // A rounding error is no keyboard.
    if (covered < 1) covered = 0;
    const toast = (place.firstElementChild ?? place).getBoundingClientRect();
    for (const kept of document.querySelectorAll('[data-kept-free]')) {
      const { left, right, top, bottom } = kept.getBoundingClientRect();
      const isBeside = right <= toast.left || left >= toast.right;
      if (isBeside || bottom <= toast.top - covered || top >= toast.bottom - covered) continue;
      covered = toast.bottom + EDGE - top;
    }
    if (covered > 0) style.marginBottom = px(covered);
    const above = root.clientHeight - place.getBoundingClientRect().top + RING;
    root.style.scrollPaddingBottom = px(above);
  };
  move();
  view?.addEventListener('resize', move);
  view?.addEventListener('scroll', move);
  return () => {
    view?.removeEventListener('resize', move);
    view?.removeEventListener('scroll', move);
    root.style.scrollPaddingBottom = '';
  };
}

interface ToastProps extends Shown {
  readonly label: string;
  /** Where it stands in the window. */
  readonly place: RefObject<HTMLElement | null>;
  readonly region: RefObject<HTMLDivElement | null>;
}

function Toast({ id, message, action, label, place, region }: ToastProps) {
  const [isHeld, setIsHeld] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isUsed = isHeld || isFocused;
  const isEnlarged = useIsZoomed();
  /** WebKit calls the click after a tap one of a mouse, so it is noted before. */
  const pressedBy = useRef('');
  const swipe = useSwipeDown(() => {
    // Another may have come while it was on its way.
    if (current?.id === id) closeToast();
  });
  useLayoutEffect(() => {
    if (place.current === null || region.current === null) return;
    // On what can be done, or on the message.
    const { current: element } = region;
    const start = element.querySelector('button') ?? element.querySelector('[role=group]');
    if (start instanceof HTMLElement) beginRegionAt(element, start);
    return keepInView(place.current);
  }, [place, region]);
  useEffect(() => {
    noteUse(isUsed);
    if (isUsed) return;
    const timer = setTimeout(closeToast, VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isUsed]);
  return (
    <div ref={region} {...REGION} role="region" aria-label={label} className="max-w-full">
      <div
        // It only listens to what happens on the toast.
        role="presentation"
        className={classes(
          'pointer-events-auto max-w-full',
          'transition-[opacity,translate,transform] duration-popover ease-enter motion-reduce:transition-none starting:translate-y-2 starting:opacity-0',
          // A finger pushes it away; in an enlarged page it moves the page.
          isEnlarged ? '' : 'touch-pinch-zoom *:touch-pinch-zoom',
        )}
        {...swipe}
        onPointerDown={(event) => {
          swipe.onPointerDown(event);
          pressedBy.current = event.pointerType;
          setIsHeld(true);
        }}
        // A pointer that lies where the toast comes up does not hold it, one that moves there does.
        // WebKit reports a move without a way for the one that lies there.
        onPointerMove={(event) => {
          swipe.onPointerMove(event);
          if (event.movementX !== 0 || event.movementY !== 0) setIsHeld(true);
        }}
        onPointerLeave={() => {
          setIsHeld(false);
        }}
        // A press beside the action takes the focus from nothing.
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        // A mouse has no swipe. Not for a finger, which misses the action more easily.
        onClick={({ target }) => {
          if (pressedBy.current !== 'mouse') return;
          if (target instanceof Element && target.closest('button') === null) closeToast();
        }}
        onFocus={() => {
          setIsFocused(true);
        }}
        onBlur={({ currentTarget }) => {
          // It keeps the focus while another window has it.
          setIsFocused(currentTarget.contains(document.activeElement));
        }}
        onKeyDown={({ key }) => {
          if (key === 'Escape') closeToast();
        }}
      >
        <ToastSurface
          message={message}
          {...(action === undefined
            ? {}
            : {
                action: {
                  ...action,
                  onPress: () => {
                    closeToast();
                    action.onPress();
                  },
                },
              })}
        />
      </div>
    </div>
  );
}

/**
 * The place of the toasts, once in the app and after everything else in it. Its `status` is always
 * there and never changes, because a screen reader reads out what comes into one that it knows
 * already; Firefox builds it anew when an element around it gets a role. Whoever has something at
 * the lower edge of the window sets `--below-toasts` to its height. `useRegionKeys` leads to the
 * toast and back.
 */
export function Toasts({ label }: { readonly label: string }) {
  const place = useRef<HTMLDivElement>(null);
  const region = useRef<HTMLDivElement>(null);
  const subscribe = useCallback((tell: () => void) => {
    const onChange = () => {
      // While the toast that goes is still there: the focus is on it, or was nowhere near.
      if (region.current !== null) leaveRegion(region.current);
      tell();
    };
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
      change(undefined);
    };
  }, []);
  const toast = useSyncExternalStore(subscribe, () => current);
  return (
    <div
      ref={place}
      // React Aria's name for what stays in use above a dialog: neither inert, nor beside it.
      data-react-aria-top-layer=""
      className="pointer-events-none fixed inset-x-0 bottom-[calc(16px+var(--below-toasts,0px)+env(safe-area-inset-bottom))] z-toast flex justify-center px-[max(16px,env(safe-area-inset-left),env(safe-area-inset-right))]"
    >
      <div role="status" className="flex max-w-full">
        {toast !== undefined && (
          <Toast key={toast.id} {...toast} label={label} place={place} region={region} />
        )}
      </div>
    </div>
  );
}
