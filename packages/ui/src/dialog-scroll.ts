import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

/**
 * What scrolls in a dialog: nothing where all of it fits; the text between the title and the actions,
 * which stay in view; or everything together, where a few lines of the text would be all that shows.
 */
export type Scrolling = 'nothing' | 'text' | 'everything';

/** In rem: a field with its label and a line of help. */
const LEAST_TEXT = 8;

const px = (length: string) => Number.parseFloat(length);

/** The room and the need of the text do not depend on what scrolls, so the answer comes to rest. */
function measure(dialog: HTMLElement, text: HTMLElement): Scrolling {
  const [outer, inner] = [dialog.getBoundingClientRect(), text.getBoundingClientRect()];
  const last = text.parentElement?.lastElementChild ?? text;
  const above = inner.top - outer.top + dialog.scrollTop;
  const below =
    last.getBoundingClientRect().bottom - inner.bottom + px(getComputedStyle(dialog).paddingBottom);
  const room = dialog.clientHeight - above - below;
  // The one is in whole pixels with the lines at both ends, the other is not.
  const need = text.scrollHeight + text.offsetHeight - text.clientHeight;
  if (need <= room + 1) return 'nothing';
  const least = LEAST_TEXT * px(getComputedStyle(document.documentElement).fontSize);
  return room < least ? 'everything' : 'text';
}

export function useScrolling(): readonly [
  dialog: RefObject<HTMLElement | null>,
  text: RefObject<HTMLDivElement | null>,
  scrolling: Scrolling,
] {
  const dialog = useRef<HTMLElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [scrolling, setScrolling] = useState<Scrolling>('nothing');
  useLayoutEffect(() => {
    const [outer, inner] = [dialog.current, text.current];
    if (outer === null || inner === null) return;
    const update = () => {
      setScrolling(measure(outer, inner));
    };
    // At once and not only with the first report, which comes after the dialog can be used.
    update();
    const observer = new ResizeObserver(update);
    const parts = [...(inner.parentElement?.children ?? []), ...inner.children];
    for (const element of [outer, ...parts]) observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [dialog, text, scrolling];
}
