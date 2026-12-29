import { type PointerEvent, useRef } from 'react';

/** What has a use for the finger itself: controls, and what scrolls (`data-scrolls`). */
const TAKEN = [
  'a',
  'button',
  'input',
  'label',
  'select',
  'summary',
  'textarea',
  '[contenteditable]',
  '[data-scrolls]',
].join();

/** In CSS pixels per millisecond, over the last moment before the finger leaves. */
const FLICK = 0.5;
const MOMENT_MS = 80;
/** In CSS pixels: a finger that only rests on the glass moves, too. */
const STILL = 16;

interface Place {
  readonly y: number;
  readonly time: number;
}

interface Swipe {
  readonly pointer: number;
  readonly from: number;
  /** Where the finger was in the last moment, the oldest first. */
  readonly recent: readonly Place[];
}

const down = (way: number) => `translateY(${String(way)}px)`;

/** How fast the finger moves down. */
function speed({ recent }: Swipe): number {
  const [first, last] = [recent.at(0), recent.at(-1)];
  if (first === undefined || last === undefined || first.y === last.y) return 0;
  return (last.y - first.y) / (last.time - first.time);
}

/**
 * Lets a finger or a pen push an element down and away: by a third of its height, or by less with a
 * flick. Otherwise it goes back to its place, as it does when the finger turns round at the end. Both
 * ways move with the element's own transition. The element says by its `touch-action` where the
 * finger is its own and not the browser's; elsewhere nothing happens.
 *
 * React Aria's sheet, which does this by scrolling, now and then stays below the window while the
 * page is already locked (adobe/react-spectrum#11015), so this is not built on it.
 */
export function useSwipeDown(onAway: () => void) {
  const current = useRef<Swipe>(undefined);

  /** The swipe with the place that this event reports. */
  const follow = (event: PointerEvent<HTMLElement>): Swipe | undefined => {
    const swipe = current.current;
    if (swipe?.pointer !== event.pointerId) return undefined;
    const now = { y: event.clientY, time: event.timeStamp };
    const recent = swipe.recent.filter(({ time }) => now.time - time <= MOMENT_MS);
    current.current = { ...swipe, recent: [...recent, now] };
    return current.current;
  };

  const end = (event: PointerEvent<HTMLElement>, mayClose: boolean) => {
    const swipe = follow(event);
    if (swipe === undefined) return;
    current.current = undefined;
    const element = event.currentTarget;
    const way = event.clientY - swipe.from;
    const isAway = way >= element.offsetHeight / 3 && speed(swipe) > -FLICK;
    const isFlick = way > STILL && speed(swipe) > FLICK;
    element.style.transition = '';
    if (!mayClose || !(isAway || isFlick)) {
      element.style.transform = '';
      return;
    }
    element.style.transitionTimingFunction = 'var(--ease-leave)';
    // Below the window, wherever it began.
    const top = element.getBoundingClientRect().top - Math.max(0, way);
    element.style.transform = down(window.innerHeight - top);
    // Nothing moves where the system asks for less motion. Something else may close it on its way.
    void Promise.allSettled(element.getAnimations().map(({ finished }) => finished)).then(onAway);
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const { currentTarget: element, target } = event;
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      // React also hands on what happens in a list that was opened from here.
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (target.closest(TAKEN) !== null) return;
      if (getComputedStyle(element).touchAction === 'auto') return;
      const { pointerId: pointer, clientY: y, timeStamp: time } = event;
      current.current = { pointer, from: y, recent: [{ y, time }] };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const swipe = follow(event);
      if (swipe === undefined) return;
      event.currentTarget.style.transition = 'none';
      event.currentTarget.style.transform = down(Math.max(0, event.clientY - swipe.from));
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      end(event, true);
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      end(event, false);
    },
  };
}
