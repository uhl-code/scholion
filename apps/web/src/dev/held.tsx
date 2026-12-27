import { type ReactNode, useLayoutEffect, useRef } from 'react';

export type HeldState = 'hovered' | 'pressed' | 'focus-visible';

interface HeldProps {
  readonly state: HeldState;
  /** The elements that show the state, where these are not the controls themselves. */
  readonly on?: string;
  readonly children: ReactNode;
}

const CONTROLS = 'button, a, input';

/**
 * Shows its control in a state that otherwise needs a pointer or the keyboard. React Aria writes
 * these states as attributes, only when they change, so an attribute set after it stays, as long as
 * nobody can reach the control. The end-to-end tests compare this with a real pointer and keyboard.
 */
export function Held({ state, on = CONTROLS, children }: HeldProps) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const control of place.current?.querySelectorAll<HTMLElement>(CONTROLS) ?? []) {
      control.tabIndex = -1;
    }
    for (const control of place.current?.querySelectorAll<HTMLElement>(on) ?? []) {
      control.setAttribute(`data-${state}`, 'true');
      // The ring of `:focus-visible` in index.css, which no attribute brings about, in place of any
      // other outline.
      if (state === 'focus-visible') {
        control.setAttribute('data-focused', 'true');
        control.classList.add('outline-2!', 'outline-offset-2!', 'outline-lapis!');
      }
    }
  });
  return (
    <div ref={place} className="pointer-events-none flex max-w-full">
      {children}
    </div>
  );
}
