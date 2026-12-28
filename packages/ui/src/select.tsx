import { Check, ChevronDown } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { Button as AriaButton } from 'react-aria-components/Button';
import { Label } from 'react-aria-components/Label';
import { ListBox, ListBoxItem } from 'react-aria-components/ListBox';
import { Select as AriaSelect } from 'react-aria-components/Select';
import { Text } from 'react-aria-components/Text';
import { Button } from './button.tsx';
import { classes } from './classes.ts';
import { FIELD, FIELD_HELP, FIELD_LABEL, FIELD_PLACE } from './field-look.ts';
import { type Align, ENTRY, ListPopover } from './list-popover.tsx';
import { useOpen } from './open.tsx';

export interface SelectOption<Value extends string> {
  readonly value: Value;
  /** Typing its first letters finds it. */
  readonly label: string;
  /** The language of the label, where it is not that of the interface. */
  readonly lang?: string;
}

interface ChoiceProps<Value extends string> {
  /** What is chosen here. */
  readonly label: ReactNode;
  readonly options: readonly SelectOption<Value>[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
  readonly isDisabled?: boolean;
}

interface SelectListProps<Value extends string> {
  readonly 'aria-labelledby': string;
  readonly options: readonly SelectOption<Value>[];
  readonly value: Value;
}

/** The options without their popover: only for the selects and for the gallery, which holds them open. */
export function SelectList<Value extends string>({
  options,
  value,
  ...name
}: SelectListProps<Value>) {
  return (
    <ListBox
      {...name}
      // Inside a select its own state is in the place of these two.
      selectionMode="single"
      selectedKeys={[value]}
      className="outline-none"
    >
      {options.map((option) => (
        <ListBoxItem
          key={option.value}
          id={option.value}
          textValue={option.label}
          {...(option.lang === undefined ? {} : { lang: option.lang })}
          className={classes('group/option', ENTRY)}
        >
          <span className="min-w-0 wrap-break-word">{option.label}</span>
          <Check className="invisible shrink-0 group-data-selected/option:visible" />
        </ListBoxItem>
      ))}
    </ListBox>
  );
}

interface FrameProps<Value extends string> extends ChoiceProps<Value> {
  readonly align: Align;
  readonly className?: string;
  /** Only the open list chooses: letters and arrows on the closed button do nothing. */
  readonly needsList?: boolean;
  /** The ID of a label outside of the select's own. */
  readonly labelledBy?: string;
  /** The control, and what stands around it. */
  readonly children: ReactNode;
}

function Frame<Value extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled = false,
  align,
  className,
  needsList = false,
  labelledBy,
  children,
}: FrameProps<Value>) {
  const [isOpen, setIsOpen] = useOpen();
  return (
    <AriaSelect
      {...(labelledBy === undefined ? {} : { 'aria-labelledby': labelledBy })}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      value={value}
      onChange={(key) => {
        const option = options.find((candidate) => candidate.value === key);
        if (option !== undefined && (isOpen || !needsList)) onChange(option.value);
      }}
      isDisabled={isDisabled}
      className={className ?? ''}
    >
      {children}
      <ListPopover name={label} align={align}>
        {(nameId) => <SelectList aria-labelledby={nameId} options={options} value={value} />}
      </ListPopover>
    </AriaSelect>
  );
}

const chosenOf = <Value extends string>({ options, value }: ChoiceProps<Value>) =>
  options.find((option) => option.value === value);

interface SelectProps<Value extends string> extends ChoiceProps<Value> {
  readonly align?: Align;
  /** The ID of a message about this choice. */
  readonly 'aria-describedby'?: string | undefined;
}

/**
 * “Language: Deutsch”: a choice beside other actions, a quiet button with label and value
 * (docs/ux/components.md#select). In a form it is a `SelectField`, whose value a letter changes
 * without opening the list, as in the forms of the systems. Here that would be a surprise: the
 * focus is back on the button, and the next letter belongs to the text.
 */
export function Select<Value extends string>({
  align = 'start',
  'aria-describedby': describedBy,
  ...choice
}: SelectProps<Value>) {
  const [label, value] = [useId(), useId()];
  const chosen = chosenOf(choice);
  return (
    <Frame {...choice} align={align} needsList labelledBy={label}>
      <Button
        kind="quiet"
        size="compact"
        aria-labelledby={`${label} ${value}`}
        {...(describedBy === undefined ? {} : { 'aria-describedby': describedBy })}
      >
        {/* A word breaks only where it is wider than the whole line, so that a bar can see how much
            room the button needs. */}
        <span
          className={classes(
            'flex min-w-0 items-center gap-1 wrap-break-word',
            align === 'end' ? 'text-end' : 'text-start',
          )}
        >
          <span className="min-w-0">
            <span id={label}>{choice.label}</span>{' '}
            <span id={value} lang={chosen?.lang}>
              {chosen?.label}
            </span>
          </span>
          <ChevronDown className="shrink-0" />
        </span>
      </Button>
    </Frame>
  );
}

/** Hover and press as on a secondary button, which has the same edge and background. */
const CHOSEN = classes(
  FIELD,
  'flex items-center justify-between gap-2 py-1 text-start data-focus-visible:border-lapis',
  'data-hovered:bg-linear-[var(--color-hover),var(--color-hover)] data-pressed:bg-linear-[var(--color-pressed),var(--color-pressed)]',
  'forced-colors:data-hovered:underline forced-colors:data-pressed:underline',
);

interface SelectFieldProps<Value extends string> extends ChoiceProps<Value> {
  /** Help that stays below the field. */
  readonly description?: ReactNode;
}

/** A choice among the fields of a form (docs/ux/components.md#select), as wide as its place. */
export function SelectField<Value extends string>({
  description,
  ...choice
}: SelectFieldProps<Value>) {
  const [label, value] = [useId(), useId()];
  const chosen = chosenOf(choice);
  return (
    <Frame {...choice} align="start" className={FIELD_PLACE}>
      <Label id={label} className={FIELD_LABEL}>
        {choice.label}
      </Label>
      <AriaButton aria-labelledby={`${label} ${value}`} className={CHOSEN}>
        <span id={value} lang={chosen?.lang} className="min-w-0">
          {chosen?.label}
        </span>
        <ChevronDown className="shrink-0" />
      </AriaButton>
      {description !== undefined && (
        <Text slot="description" className={FIELD_HELP}>
          {description}
        </Text>
      )}
    </Frame>
  );
}
