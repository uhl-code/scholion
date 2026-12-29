// What a menu and the list of a select have in common (docs/ux/components.md#popover-and-menu).
import { type ReactNode, useContext, useId } from 'react';
import { Popover } from 'react-aria-components/Popover';
import { classes } from './classes.ts';
import { focusBack } from './focus-back.ts';
import { InDialog } from './layer.ts';
import { REGION } from './regions.ts';

/** The surface, also for the gallery, which holds lists open. */
export const POPOVER_LOOK = classes(
  'rounded-popover border border-raised-border bg-vellum-raised p-1 text-ink shadow-popover',
);

/** One entry. Forced colours take away the backgrounds, so a line shows hover and press as on buttons. */
export const ENTRY = classes(
  'flex min-h-8 items-center justify-between gap-x-4 rounded-chip px-2 py-1 pointer-coarse:min-h-11',
  'outline-0 data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-lapis',
  // Hover and press lie over the ground of the current entry, which would hide them.
  'data-selected:bg-selected data-disabled:text-ink-faint',
  'data-hovered:bg-linear-[var(--color-hover),var(--color-hover)] data-pressed:bg-linear-[var(--color-pressed),var(--color-pressed)]',
  'forced-colors:data-hovered:underline forced-colors:data-pressed:underline',
);

/** The distance to every edge of the window: that of the last control in the bar of a phone. */
const EDGE = 8;

/** The end of the control that the list lines up with. */
export type Align = 'start' | 'end';

interface ListPopoverProps {
  /** What the list is, for screen readers. */
  readonly name: ReactNode;
  readonly align: Align;
  /** The list, named by the element with this ID. */
  readonly children: (nameId: string) => ReactNode;
}

/**
 * The popover below a control. It fades in and is gone at once, so that the focus is back on its
 * control when the next key is pressed.
 */
export function ListPopover({ name, align, children }: ListPopoverProps) {
  const nameId = useId();
  const inDialog = useContext(InDialog);
  return (
    <Popover
      ref={focusBack}
      {...REGION}
      className={classes(
        POPOVER_LOOK,
        // React Aria writes a layer of its own on the element. The list of a dialog comes after the
        // dialog in the page, so on the same layer it lies above it.
        inDialog ? 'z-dialog!' : 'z-popover!',
        // React Aria keeps the distance to every edge of the window but lets a wide list leave it. The
        // width does not depend on the place: otherwise the place found for one width brings about
        // another, and from right to left WebKit reports that its observers of the size go round in
        // circles.
        'w-max max-w-[calc(100vw-16px)] min-w-(--trigger-width) overflow-auto',
        'transition-opacity duration-popover ease-enter motion-reduce:transition-none data-entering:opacity-0',
        // React Aria waits for whatever still moves, and the list may close while it fades in.
        'data-exiting:transition-none',
      )}
      placement={`bottom ${align}`}
      offset={4}
      containerPadding={EDGE}
      aria-labelledby={nameId}
    >
      {/* The open list makes the rest of the page inert, and Chromium takes no name from there. */}
      <span id={nameId} hidden>
        {name}
      </span>
      {children(nameId)}
    </Popover>
  );
}
