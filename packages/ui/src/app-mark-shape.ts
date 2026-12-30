// The drawing of the app mark, in one place for the bar (app-mark.tsx), the favicon and the icons of
// the installed app (apps/web/config/icons.ts); docs/ux/design-system.md#imagery-app-icon-and-sound.

/** A rectangle with round corners, in units of the mark's grid. */
export interface RoundRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
}

/** The mark is drawn on a square of this size: one unit is one pixel in the bar. */
export const MARK_SIZE = 22;
/** The page, whose edge is one unit wide and lies half inside and half outside of this. */
export const MARK_PAGE: RoundRect = { x: 0.5, y: 0.5, width: 21, height: 21, rx: 4.5 };
/** The one mark in its margin. */
export const MARK_LINE: RoundRect = { x: 16, y: 5, width: 2, height: 12, rx: 1 };
