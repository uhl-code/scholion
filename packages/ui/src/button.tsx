import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from 'react-aria-components/Button';
import { ProgressBar } from 'react-aria-components/ProgressBar';
import { type ButtonKind, buttonLook, type ButtonSize } from './button-look.ts';

/**
 * Only a button with an icon can wait for the network: the ring takes the icon's place, so that the
 * width stays.
 */
type IconAndLoading =
  | {
      readonly icon: ReactNode;
      /**
       * What the button waits for, for screen readers (“Looking up the DOI”), for as long as it
       * does. It keeps the focus and takes no press. Whoever started the work says how it ended, in a
       * status or an alert. Local work never waits.
       */
      readonly loading?: string | undefined;
    }
  | { readonly icon?: undefined; readonly loading?: undefined };

type ButtonProps = Omit<
  AriaButtonProps,
  'children' | 'className' | 'isPending' | 'render' | 'style'
> &
  IconAndLoading & {
    readonly ref?: Ref<HTMLButtonElement>;
    readonly kind?: ButtonKind;
    readonly size?: ButtonSize;
    /** The label: a verb that says what happens. */
    readonly children: ReactNode;
  };

/** The progress ring: three quarters of a circle that turn, or stand still where motion is reduced. */
function Ring({ label }: { readonly label: string }) {
  return (
    <ProgressBar
      aria-label={label}
      isIndeterminate
      className="grid place-items-center"
      // The button is named by what it contains. Inside such a name some browsers and test tools take
      // the value of a progress bar and not its label, and React Aria gives this one no value.
      render={(bar) => <div {...bar} aria-valuetext={label} />}
    >
      <svg
        className="size-3 animate-turn motion-reduce:animate-none"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {/* As thick as the icon it replaces, also with larger text. */}
        <path d="M11.25 6A5.25 5.25 0 1 1 6 .75" vectorEffect="non-scaling-stroke" />
      </svg>
    </ProgressBar>
  );
}

/** A button of docs/ux/components.md#buttons. An action that leads to an address is a `ButtonLink`. */
export function Button({
  kind = 'secondary',
  size = 'default',
  icon,
  loading,
  children,
  ...props
}: ButtonProps) {
  return (
    <AriaButton {...props} isPending={loading !== undefined} className={buttonLook(kind, size)}>
      {icon === undefined ? (
        children
      ) : (
        // The icon stays beside the first line when the label wraps.
        <span className="flex items-start gap-2 text-start">
          <span className="grid h-[1lh] w-4 shrink-0 place-items-center *:size-4">
            {loading === undefined ? icon : <Ring label={loading} />}
          </span>
          {children}
        </span>
      )}
    </AriaButton>
  );
}
