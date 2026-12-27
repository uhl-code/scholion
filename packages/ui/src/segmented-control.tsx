import type { ReactNode } from 'react';
import { RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup';
import { SelectionIndicator } from 'react-aria-components/SelectionIndicator';
import { classes } from './classes.ts';

interface Segment<Value extends string> {
  readonly value: Value;
  readonly label: string;
  /** A glyph in front of the label, 16 px. */
  readonly icon?: ReactNode;
}

/** What is chosen here, for screen readers: a name of its own or that of a visible label. */
type Name = { readonly 'aria-label': string } | { readonly 'aria-labelledby': string };

type SegmentedControlProps<Value extends string> = Name & {
  readonly segments: readonly Segment<Value>[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
  readonly isDisabled?: boolean;
};

/**
 * A segment fills the height of the track, so that a finger has all of it; what shows is 2 px
 * smaller on every side. Hover and press belong to the others: the chosen one does nothing.
 */
const SEGMENT = classes(
  'group/segment relative inline-flex min-h-8 max-w-full items-center justify-center rounded-popover px-3 py-1.5',
  'text-center text-ui-small font-medium wrap-anywhere text-ink-muted data-disabled:text-ink-faint not-data-disabled:data-selected:text-ink',
  'pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  'before:absolute before:inset-0.5 before:rounded-button',
  'not-data-selected:data-hovered:before:bg-hover not-data-selected:data-pressed:before:bg-pressed',
  // The tint of a press adds to that of the track, and `ink-muted` would fall below 4.5:1 on both.
  'not-data-selected:data-pressed:text-ink',
  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-lapis',
  // Forced colours take away every background: there a line under the label shows hover and press,
  // and the chosen segment has the colours of the page the other way round. `Highlight` and its text
  // would be too close to each other in Firefox and WebKit (2.9:1 and 3.8:1).
  'forced-colors:not-data-selected:data-hovered:underline forced-colors:not-data-selected:data-pressed:underline',
  'forced-colors:data-selected:forced-color-adjust-none forced-colors:data-disabled:data-selected:text-[Canvas]',
  'forced-colors:not-data-disabled:data-selected:text-[Canvas]',
);

/**
 * With an edge: the tint of the track alone is far below the 3:1 a state needs (WCAG 1.4.11). Behind
 * the labels, which it would cover while it slides past them.
 */
const INDICATOR = classes(
  'absolute inset-0.5 -z-1 rounded-button border border-line-strong bg-vellum-raised',
  'transition-[translate] duration-popover ease-move motion-reduce:transition-none',
  'group-data-disabled/segment:border-ink-faint',
  'forced-colors:border-[CanvasText] forced-colors:bg-[CanvasText]',
  'forced-colors:group-data-disabled/segment:border-[GrayText] forced-colors:group-data-disabled/segment:bg-[GrayText]',
);

/**
 * One of a few choices that all stay in sight (docs/ux/components.md#segmented-control-and-tabs): a
 * group of radio buttons, so one stop for Tab, and the arrow keys choose.
 */
export function SegmentedControl<Value extends string>({
  segments,
  value,
  onChange,
  isDisabled = false,
  ...name
}: SegmentedControlProps<Value>) {
  return (
    <RadioGroup
      {...name}
      orientation="horizontal"
      value={value}
      isDisabled={isDisabled}
      onChange={(chosen) => {
        const segment = segments.find((candidate) => candidate.value === chosen);
        if (segment !== undefined) onChange(segment.value);
      }}
      className="isolate flex w-fit max-w-full flex-wrap rounded-popover bg-hover forced-colors:outline forced-colors:-outline-offset-1 forced-colors:outline-[CanvasText] forced-colors:data-disabled:outline-[GrayText]"
    >
      {segments.map((segment) => (
        <RadioField key={segment.value} value={segment.value} className="flex max-w-full">
          <RadioButton className={SEGMENT}>
            <SelectionIndicator className={INDICATOR} />
            <span className="relative inline-flex items-start gap-2 text-start">
              {segment.icon !== undefined && (
                <span className="grid h-[1lh] w-4 shrink-0 place-items-center *:size-4">
                  {segment.icon}
                </span>
              )}
              {segment.label}
            </span>
          </RadioButton>
        </RadioField>
      ))}
    </RadioGroup>
  );
}
