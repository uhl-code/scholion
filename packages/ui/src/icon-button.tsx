import type { ReactNode } from 'react';
import { Button, type ButtonProps } from 'react-aria-components/Button';
import { PRESS } from './button-look.ts';
import { classes } from './classes.ts';
import { useCloseTooltip, WithTooltip } from './tooltip.tsx';

interface IconButtonProps extends Omit<
  ButtonProps,
  | 'aria-label'
  | 'aria-labelledby'
  | 'aria-pressed'
  | 'children'
  | 'className'
  | 'isPending'
  | 'render'
  | 'style'
> {
  /** What the button does: its name for screen readers and its tooltip. */
  readonly label: string;
  /** The icon, which takes its size from here: 20 px, for a finger 22. */
  readonly children: ReactNode;
  /**
   * For a button that switches something on and off (a pane, bold text): whether it is on. The name
   * stays the same in both states.
   */
  readonly isSelected?: boolean;
  /**
   * For an icon that points to a side (a pane, a step back or forward): turned round where the
   * interface runs from right to left (docs/tech/i18n.md#right-to-left).
   */
  readonly isDirectional?: boolean;
}

const LOOK = classes(
  'inline-grid size-7 shrink-0 place-items-center rounded-button *:size-5',
  'pointer-coarse:size-11 pointer-coarse:*:size-5.5',
  'text-ink-muted data-hovered:bg-hover data-pressed:bg-pressed data-disabled:text-ink-faint',
  // On: with an edge, because the tint alone is far below the 3:1 a state needs (WCAG 1.4.11).
  'border border-transparent aria-pressed:border-line-strong aria-pressed:bg-hover aria-pressed:text-ink',
  'aria-pressed:data-disabled:border-line not-forced-colors:aria-pressed:data-hovered:bg-pressed',
  'not-forced-colors:aria-pressed:data-pressed:bg-linear-[var(--color-hover),var(--color-hover)]',
  // Forced colours take away the tints: there every icon button has an edge, which says that it is one,
  // and one that is on is filled. A transparent border would leave its colour to the browser. Filled
  // with the text colour of the page: `Highlight` with its text would be 2.9:1 in Firefox.
  'forced-colors:border-[ButtonBorder] forced-colors:data-disabled:border-[GrayText]',
  // Thicker under the pointer than the 2 px of high contrast, which may be on as well.
  'forced-colors:data-hovered:border-3 forced-colors:data-pressed:border-3',
  'forced-colors:aria-pressed:data-hovered:border-[Highlight] forced-colors:aria-pressed:data-pressed:border-[Highlight]',
  'forced-colors:aria-pressed:bg-[CanvasText] forced-colors:aria-pressed:text-[Canvas] forced-colors:aria-pressed:forced-color-adjust-none',
  'forced-colors:aria-pressed:data-disabled:border-[GrayText] forced-colors:aria-pressed:data-disabled:bg-[GrayText] forced-colors:aria-pressed:data-disabled:text-[Canvas]',
  PRESS,
);

function Face({
  label,
  isSelected,
  isDirectional = false,
  onPressStart,
  ...props
}: IconButtonProps) {
  const closeTooltip = useCloseTooltip();
  return (
    <Button
      {...props}
      aria-label={label}
      {...(isSelected === undefined ? {} : { 'aria-pressed': isSelected })}
      onPressStart={(event) => {
        closeTooltip();
        onPressStart?.(event);
      }}
      className={classes(LOOK, isDirectional ? 'rtl:*:-scale-x-100' : undefined)}
      // React Aria describes the button by its open tooltip, whose words are the button's name: a
      // screen reader would say them twice.
      render={(button) => <button {...button} aria-describedby={props['aria-describedby']} />}
    />
  );
}

/** A button that shows only an icon (docs/ux/components.md#buttons). */
export function IconButton(props: IconButtonProps) {
  return (
    <WithTooltip tooltip={props.label}>
      <Face {...props} />
    </WithTooltip>
  );
}
