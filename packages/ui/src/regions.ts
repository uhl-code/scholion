// F6 and Shift+F6 go round the regions of the window (docs/ux/interaction.md#focus-management).
// React Aria's landmarks do so too, but lead into a page that an open dialog has made inert, and
// from a dialog to nowhere (1.23.0).
import { useEffect } from 'react';

/** Marks a region: a landmark of the page, or a layer above it. */
export const REGION = { 'data-region': '' } as const;

const MARKED = '[data-region]';

/** What had the focus last in a region. */
const lastIn = new WeakMap<HTMLElement, HTMLElement>();
/** What has it first in a region that comes and goes by itself. */
const startOf = new WeakMap<HTMLElement, HTMLElement>();
/** What had it before the focus came into a region. */
const before = new WeakMap<HTMLElement, HTMLElement>();

/** Those that can take the focus now, in the order of the page. */
const regions = (): readonly HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(MARKED)].filter(
    (region) => region.closest('[inert]') === null && region.getClientRects().length > 0,
  );

/** Gives an element an attribute for as long as it has the focus, also while the window has none. */
function markFocused(element: HTMLElement, attribute: string, value: string): void {
  element.setAttribute(attribute, value);
  const onBlur = () => {
    if (element === document.activeElement) return;
    element.removeEventListener('blur', onBlur);
    element.removeAttribute(attribute);
  };
  element.addEventListener('blur', onBlur);
}

function focus(element: HTMLElement | undefined, options?: FocusOptions): boolean {
  // The ring shows also after a press, because the focus moves without one here.
  element?.focus({ ...options, focusVisible: true });
  if (element === undefined || element !== document.activeElement) return false;
  // For what shows no ring when it gets the focus otherwise, such as a dialog that opens.
  markFocused(element, 'data-reached', '');
  return true;
}

/** The same for what takes no focus otherwise, or a press on its text would give it the focus. */
function lend(element: HTMLElement): void {
  if (focus(element)) return;
  markFocused(element, 'tabindex', '-1');
  focus(element, { preventScroll: true });
}

/** Says where the focus begins in a region that comes and goes by itself, and not on the whole. */
export function beginRegionAt(region: HTMLElement, element: HTMLElement): void {
  startOf.set(region, element);
}

function enter(region: HTMLElement): void {
  const last = lastIn.get(region);
  if (last !== undefined && region.contains(last) && focus(last)) return;
  const start = startOf.get(region);
  lend(start !== undefined && region.contains(start) ? start : region);
}

/** Leads out of a region that goes away: to where the focus came from, or to the page. */
export function leaveRegion(region: HTMLElement): void {
  if (!region.contains(document.activeElement)) return;
  const from = before.get(region);
  if (focus(from)) return;
  const others = regions().filter((other) => other !== region);
  const next =
    others.find((other) => other === from) ??
    others.find((other) => other.matches('main')) ??
    others.at(-1);
  if (next !== undefined) enter(next);
}

function remember({ target, relatedTarget }: FocusEvent): void {
  if (!(target instanceof HTMLElement)) return;
  const region = target.closest<HTMLElement>(MARKED);
  if (region === null) return;
  if (target !== region) lastIn.set(region, target);
  if (!(relatedTarget instanceof HTMLElement)) before.delete(region);
  else if (!region.contains(relatedTarget)) before.set(region, relatedTarget);
}

function goRound(event: KeyboardEvent): void {
  if (event.key !== 'F6' || event.ctrlKey || event.altKey || event.metaKey) return;
  // An input method has its own use for it: in Japanese ones F6 turns what is typed into hiragana.
  if (event.isComposing) return;
  const all = regions();
  const here = all.findIndex((region) => region.contains(document.activeElement));
  const step = event.shiftKey ? -1 : 1;
  // Whatever had the focus may have gone with what the toast is about.
  const passing =
    document.activeElement === document.body
      ? all.find((region) => startOf.has(region))
      : undefined;
  const next =
    passing ??
    (here < 0 && event.shiftKey ? all.at(-1) : all[(here + step + all.length) % all.length]);
  // With nowhere to go the key is the browser's, which leads to its own bars.
  if (next === undefined || next === all[here]) return;
  event.preventDefault();
  enter(next);
}

/** Once around the app: lets F6 and Shift+F6 go round everything that is marked as a `REGION`. */
export function useRegionKeys(): void {
  useEffect(() => {
    document.addEventListener('focusin', remember);
    document.addEventListener('keydown', goRound);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('keydown', goRound);
    };
  }, []);
}
