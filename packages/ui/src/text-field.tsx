import { TriangleAlert } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { FieldError } from 'react-aria-components/FieldError';
import { Input } from 'react-aria-components/Input';
import { Label } from 'react-aria-components/Label';
import { Text } from 'react-aria-components/Text';
import {
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components/TextField';
import { useAfterPress } from './after-press.ts';
import { classes } from './classes.ts';

/** No `false` or `null`, which would show an empty error. */
type Words = string | ReactElement | undefined;

/**
 * Without what has no look yet (read-only, required), and without the browser's own validation: its
 * messages come in the language of the browser, not in that of the interface.
 */
interface TextFieldProps extends Omit<
  AriaTextFieldProps,
  | 'aria-label'
  | 'aria-labelledby'
  | 'children'
  | 'className'
  | 'isInvalid'
  | 'isReadOnly'
  | 'isRequired'
  | 'maxLength'
  | 'minLength'
  | 'pattern'
  | 'render'
  | 'style'
  | 'type'
  | 'validate'
  | 'validationBehavior'
> {
  /** What belongs into the field, always visible. */
  readonly label: ReactNode;
  /** Help that stays below the field. */
  readonly description?: Words;
  /** What is wrong and what to do about it, for as long as it is. The field keeps what was typed. */
  readonly error?: Words;
  /** An example, never the only hint: it is gone with the first letter. */
  readonly placeholder?: string;
  /** Not `email` or `url`, which the browser would check itself; `inputMode` brings their keyboard. */
  readonly type?: 'text' | 'password' | 'search' | 'tel';
  /**
   * A DOI, an address, a key: it reads from left to right in every language, or its parts would
   * change places, and no keyboard corrects it.
   */
  readonly isCode?: boolean;
}

const CODE = { dir: 'ltr', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } as const;

const FIELD = classes(
  'min-h-9 w-full rounded-chip border border-line-strong bg-vellum px-3 text-ui-body text-ellipsis text-ink placeholder:text-ink-muted',
  // For a finger with larger text: an iPhone zooms into a field whose text is smaller than 16 px.
  'pointer-coarse:min-h-11 pointer-coarse:text-ui-title pointer-coarse:font-normal',
  // The focus ring is `lapis` in either case, so the edge can go on saying that something is wrong.
  'data-invalid:border-rubric not-data-invalid:data-focused:border-lapis',
  'data-disabled:border-line data-disabled:text-ink-faint data-disabled:placeholder:text-ink-faint',
  // Forced colours give an example the colour of what is typed.
  'forced-colors:data-disabled:border-[GrayText] forced-colors:placeholder:italic',
);

/** A field for one line of text (docs/ux/components.md#inputs), as wide as the place it stands in. */
export function TextField({
  label,
  description,
  error,
  placeholder,
  type = 'text',
  isCode = false,
  onBlur,
  ...props
}: TextFieldProps) {
  const [shownError, holdError] = useAfterPress(error);
  return (
    <AriaTextField
      {...props}
      type={type}
      isInvalid={shownError !== undefined && shownError !== ''}
      validationBehavior="aria"
      onBlur={(event) => {
        holdError();
        onBlur?.(event);
      }}
      className="w-full text-ui-small wrap-anywhere"
    >
      <Label className="mb-1 block font-medium">{label}</Label>
      <Input
        {...(placeholder !== undefined && { placeholder })}
        {...(isCode && CODE)}
        className={FIELD}
      />
      {description !== undefined && (
        <Text slot="description" className="mt-1 block text-ink-muted">
          {description}
        </Text>
      )}
      {/* Here before any error, so that a screen reader reads out the one that appears. */}
      <div aria-live="polite" aria-atomic="true">
        <FieldError className="mt-1 flex items-start gap-2 text-rubric">
          <span className="grid h-[1lh] shrink-0 place-items-center">
            <TriangleAlert />
          </span>
          <span>{shownError}</span>
        </FieldError>
      </div>
    </AriaTextField>
  );
}
