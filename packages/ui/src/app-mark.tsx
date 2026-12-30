import { MARK_LINE, MARK_PAGE, MARK_SIZE } from './app-mark-shape.ts';

/**
 * The mark of the app in its bar: a page of vellum with one margin mark in lapis
 * (docs/ux/design-system.md#imagery-app-icon-and-sound). The name stands beside it, so a screen
 * reader hears nothing here. It is a sign, not a control with a direction, so nothing mirrors it.
 */
export function AppMark() {
  return (
    <svg
      className="size-5.5 shrink-0"
      viewBox={`0 0 ${String(MARK_SIZE)} ${String(MARK_SIZE)}`}
      aria-hidden="true"
    >
      <rect className="fill-vellum stroke-line" {...MARK_PAGE}></rect>
      <rect className="fill-lapis" {...MARK_LINE}></rect>
    </svg>
  );
}
