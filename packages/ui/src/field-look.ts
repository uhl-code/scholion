// What a field is, whether someone types in it (`TextField`) or chooses from a list (`SelectField`):
// docs/ux/components.md#inputs.
import { classes } from './classes.ts';

/** A field with what belongs to it, as wide as the place it stands in. */
export const FIELD_PLACE = classes('w-full text-ui-small wrap-anywhere');

export const FIELD_LABEL = classes('mb-1 block font-medium');

export const FIELD_HELP = classes('mt-1 block text-ink-muted');

/** The box itself, without the states that only one kind of field has. */
export const FIELD = classes(
  'min-h-9 w-full rounded-chip border border-line-strong bg-vellum px-3 text-ui-body text-ink',
  // For a finger with larger text: an iPhone zooms into a field whose text is smaller than 16 px.
  'pointer-coarse:min-h-11 pointer-coarse:text-ui-title pointer-coarse:font-normal',
  'data-disabled:border-line data-disabled:text-ink-faint forced-colors:data-disabled:border-[GrayText]',
);
