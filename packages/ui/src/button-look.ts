// How buttons look, in one place for `Button`, `ButtonLink` and `IconButton`
// (docs/ux/components.md#buttons). React Aria marks the states of buttons and links with the same
// attributes. In forced colours the overlays of hover and press have the colour of the page, so a
// line under the label shows both states.
import { classes } from './classes.ts';

/** `irreversible`: only for the last step of a confirmation that nothing can undo. */
export type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger' | 'irreversible';
/** `compact` stands in bars and beside other actions; for a finger both are at least 44 px high and wide. */
export type ButtonSize = 'default' | 'compact';

/**
 * 1 px down for the press itself (90 ms), not for as long as a list hangs below the button, which
 * keeps it pressed.
 */
export const PRESS = classes(
  'transition-transform duration-press ease-move motion-reduce:transition-none',
  'not-aria-expanded:data-pressed:translate-y-px',
);

/** A word that is wider than the window (German, at twice the text size) breaks. */
const EVERY_KIND = classes(
  'inline-flex max-w-full items-center justify-center gap-2 rounded-button py-1 text-center font-medium wrap-anywhere',
  'pointer-coarse:min-h-11 pointer-coarse:min-w-11 data-disabled:text-ink-faint',
  'forced-colors:data-hovered:underline forced-colors:data-pressed:underline',
  PRESS,
);

/**
 * Hover and press lie over the fill, in the colour of the label: `ink` would hardly show there. A
 * disabled one is empty, because a grey fill means that a button is pressed.
 *
 * In forced colours the browser would draw the label on a plate of the label's own colour, so a
 * filled button keeps the system colours of its tokens there, without the overlays, which would
 * cover them.
 */
const FILLED = classes(
  'text-on-lapis forced-colors:bg-none! forced-colors:forced-color-adjust-none',
  'data-hovered:bg-linear-[var(--color-filled-hover),var(--color-filled-hover)]',
  'data-pressed:bg-linear-[var(--color-filled-pressed),var(--color-filled-pressed)]',
  'data-disabled:bg-transparent data-disabled:outline-(length:--border-width-default) data-disabled:-outline-offset-(--border-width-default) data-disabled:outline-line',
  'forced-colors:data-disabled:outline-[GrayText]',
);
const OUTLINED = classes(
  'border border-line-strong bg-vellum data-disabled:border-line forced-colors:data-disabled:border-[GrayText]',
  'data-hovered:bg-linear-[var(--color-hover),var(--color-hover)]',
  'data-pressed:bg-linear-[var(--color-pressed),var(--color-pressed)]',
);

/**
 * Where a quiet button ends in forced colours. No border: it would make the button larger. It gives
 * way to the focus ring, by the same condition of the browser that shows the ring.
 */
const QUIET_EDGE = classes(
  'forced-colors:not-focus-visible:outline forced-colors:not-focus-visible:-outline-offset-1',
  'forced-colors:not-focus-visible:outline-[ButtonBorder]',
  'forced-colors:not-focus-visible:data-disabled:outline-[GrayText]',
);

const KINDS: Readonly<Record<ButtonKind, string>> = {
  primary: classes('bg-lapis', FILLED),
  secondary: classes('text-ink', OUTLINED),
  quiet: classes('text-ink-muted data-hovered:bg-hover data-pressed:bg-pressed', QUIET_EDGE),
  danger: classes('text-rubric', OUTLINED),
  irreversible: classes('bg-rubric', FILLED),
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  default: classes('min-h-9 px-4 text-ui-body'),
  compact: classes('min-h-8 px-3 text-ui-small'),
};

export const buttonLook = (kind: ButtonKind, size: ButtonSize): string =>
  classes(EVERY_KIND, SIZES[size], KINDS[kind]);
