import { type ReactNode, useLayoutEffect, useRef } from 'react';

export type HeldState = 'hovered' | 'pressed' | 'focus-visible';

interface HeldProps {
  /** At rest without one, for a list that is held open. */
  readonly state?: HeldState;
  /** The elements that show the state, where these are not the controls themselves. */
  readonly on?: string;
  /** Its focus ring is not the one of the page. */
  readonly drawsRing?: boolean;
  readonly children: ReactNode;
}

const CONTROLS = 'button, a, input';
/** Where the focus goes: in a list to its entries, or to the list itself. */
const FOCUSABLE = `${CONTROLS}, [role=listbox], [role=menu], [role=option], [role^=menuitem]`;

function hold(
  place: HTMLElement,
  { state, on = CONTROLS, drawsRing = false }: Omit<HeldProps, 'children'>,
): void {
  for (const control of place.querySelectorAll<HTMLElement>(FOCUSABLE)) control.tabIndex = -1;
  if (state === undefined) return;
  for (const control of place.querySelectorAll<HTMLElement>(on)) {
    control.setAttribute(`data-${state}`, 'true');
    if (state !== 'focus-visible') continue;
    control.setAttribute('data-focused', 'true');
    // The ring of `:focus-visible` in index.css, which no attribute brings about, in place of any
    // other outline. The entries of a list draw their own.
    if (!drawsRing && !control.matches('[role=option], [role^=menuitem]')) {
      control.classList.add('outline-2!', 'outline-offset-2!', 'outline-lapis!');
    }
  }
}

/**
 * Shows its control in a state that otherwise needs a pointer or the keyboard. React Aria writes
 * these states as attributes, only when they change, so an attribute set after it stays, as long as
 * nobody can reach the control. The end-to-end tests compare this with a real pointer and keyboard.
 */
export function Held({ children, ...props }: HeldProps) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = place.current;
    if (element === null) return;
    hold(element, props);
    // A list has its entries only after it has seen all of them.
    const observer = new MutationObserver(() => {
      hold(element, props);
    });
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  });
  return (
    <div ref={place} className="pointer-events-none flex max-w-full">
      {children}
    </div>
  );
}
