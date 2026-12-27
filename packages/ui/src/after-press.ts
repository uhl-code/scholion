import { useEffect, useRef, useState } from 'react';

/** How long the click may take to follow the finger or the button that was lifted, in ms. */
const CLICK_WAIT = 300;

/**
 * Holds a value back while a press is under way. An error that a field shows when it loses the focus
 * moves what stands below it: a button there would slip away between the press, which takes the
 * focus, and its click, which would then miss it. With the keyboard nothing is held back.
 *
 * Returns the value to show, and what to call when the focus is lost.
 */
export function useAfterPress<Value>(value: Value): readonly [shown: Value, hold: () => void] {
  const [held, setHeld] = useState<{ readonly value: Value }>();
  const isPressing = useRef(false);
  useEffect(() => {
    let timer: number | undefined;
    const end = () => {
      isPressing.current = false;
      setHeld(undefined);
    };
    const endAfter = (wait: number) => () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(end, wait);
    };
    const start = () => {
      window.clearTimeout(timer);
      isPressing.current = true;
    };
    // A finger takes the focus only after it was lifted, with the click right behind it. A press that
    // ends elsewhere may bring none.
    const listeners = [
      ['pointerdown', start],
      ['pointerup', endAfter(CLICK_WAIT)],
      ['pointercancel', endAfter(0)],
      // After every handler of the click itself.
      ['click', endAfter(0)],
    ] as const;
    // While the event is on its way down, because React Aria stops it on its way up.
    for (const [type, listener] of listeners) window.addEventListener(type, listener, true);
    return () => {
      window.clearTimeout(timer);
      for (const [type, listener] of listeners) window.removeEventListener(type, listener, true);
    };
  }, []);
  return [
    held === undefined ? value : held.value,
    () => {
      if (isPressing.current) setHeld({ value });
    },
  ];
}
