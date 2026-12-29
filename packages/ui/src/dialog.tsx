import {
  type ReactElement,
  type ReactNode,
  type Ref,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
} from 'react';
import { Dialog as AriaDialog, DialogTrigger } from 'react-aria-components/Dialog';
import { Modal, ModalOverlay } from 'react-aria-components/Modal';
import { Button } from './button.tsx';
import { classes } from './classes.ts';
import { type Scrolling, useScrolling } from './dialog-scroll.ts';
import { focusBack } from './focus-back.ts';
import { InDialog } from './layer.ts';
import { useOpen } from './open.tsx';
import { REGION } from './regions.ts';
import { useSwipeDown } from './swipe.ts';
import { KEPT_FREE } from './toast.tsx';
import { isZoomed as isEnlarged, useIsZoomed } from './zoom.ts';

export type DialogSize = 'small' | 'medium' | 'large';

const WIDTH: Readonly<Record<DialogSize, string>> = {
  small: 'tablet:max-w-[480px]',
  medium: 'tablet:max-w-[640px]',
  large: 'tablet:max-w-[880px]',
};

const MOVES = classes(
  'duration-panel ease-enter motion-reduce:transition-none',
  // Gone at once, like a list. React Aria waits for whatever still moves.
  'data-exiting:transition-none',
);

/** A sheet moves with the finger, which scrolls nothing here; two fingers still enlarge the page. */
const DRAGS = 'max-tablet:touch-pinch-zoom';
/** What scrolls keeps to itself what is left of the way at its end. */
const CONTAINS = 'overscroll-contain';

const SURFACE = classes(
  'flex max-h-[92%] w-full flex-col border border-raised-border bg-vellum-raised text-ink shadow-dialog',
  // On a phone from the lower edge, where the thumb is; from tablets on in the middle. The border
  // counts as part of the padding, so that the contents stand on the grid of the page.
  'self-end rounded-ss-sheet rounded-se-sheet border-b-0 [--edge:calc(16px-var(--border-width-default))]',
  'tablet:max-h-full tablet:self-center tablet:rounded-dialog tablet:border-b tablet:[--edge:calc(24px-var(--border-width-default))]',
  'transition-transform',
  MOVES,
);

const TEXT: Readonly<Record<Scrolling, string>> = {
  // Forced colours would draw a line that has no colour, too.
  nothing: classes('min-h-0 overflow-auto border-transparent forced-colors:border-[Canvas]'),
  // A line where the text goes on behind the title and the actions.
  text: classes('min-h-0 overflow-auto border-line'),
  everything: classes('shrink-0 border-transparent forced-colors:border-[Canvas]'),
};

interface DialogAction {
  /** A verb that says what happens. */
  readonly label: ReactNode;
  /**
   * `irreversible` for what nothing can undo: a screen reader then reads the text at once and not
   * only the title, and Enter in a field does not set it off.
   */
  readonly kind?: 'primary' | 'irreversible';
  /** Does it and then closes the dialog, or leaves it open to say what is missing. */
  readonly onPress: (close: () => void) => void;
}

interface SurfaceProps {
  readonly title: ReactNode;
  readonly size?: DialogSize;
  /** The way out, which every dialog has: “Cancel”, or “Close” where there is only something to read. */
  readonly dismiss: ReactNode;
  /** The one thing that the dialog is there for. Enter in a field does it, too. */
  readonly action?: DialogAction;
  /**
   * Something was typed or chosen that closing would lose. From then on Escape and a press beside the
   * dialog only lead to the way out, and no swipe closes it.
   */
  readonly keepsInput?: boolean;
  readonly children: ReactNode;
}

function Surface({
  title,
  size = 'small',
  dismiss,
  action,
  keepsInput = false,
  wayOut,
  onClose,
  children,
}: SurfaceProps & { readonly wayOut: Ref<HTMLButtonElement>; readonly onClose: () => void }) {
  const titleId = useId();
  const textId = useId();
  const [dialog, text, scrolling] = useScrolling();
  const swipe = useSwipeDown(onClose);
  const surface = useRef<HTMLDivElement>(null);
  const isZoomed = useIsZoomed();
  const finger = isZoomed ? '' : DRAGS;
  const contains = isZoomed ? '' : CONTAINS;
  useEffect(() => {
    // The part of an enlarged page that shows may lie far above the sheet.
    if (isEnlarged()) surface.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const warns = action?.kind === 'irreversible';
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    // React hands on what happens in a dialog that was opened from this one.
    if (event.target === event.currentTarget && !warns) action?.onPress(onClose);
  };
  return (
    <Modal
      ref={surface}
      className={classes(
        SURFACE,
        WIDTH[size],
        finger,
        // Where the page is enlarged, it stands where it will be looked for at once.
        isZoomed ? '' : 'max-tablet:data-entering:translate-y-full',
      )}
      {...(keepsInput ? {} : swipe)}
    >
      <div className="h-[28px] shrink-0 pt-[8px] tablet:hidden">
        {!keepsInput && (
          <div className="mx-auto hidden h-[4px] w-[36px] rounded-full bg-line-strong pointer-coarse:block forced-colors:bg-[CanvasText]" />
        )}
      </div>
      <AriaDialog
        ref={dialog}
        {...REGION}
        aria-labelledby={titleId}
        {...(warns ? { role: 'alertdialog', 'aria-describedby': textId } : {})}
        {...(scrolling === 'everything' ? { 'data-scrolls': true } : {})}
        className={classes(
          'flex min-h-0 flex-col overflow-auto pb-[max(16px,env(safe-area-inset-bottom))] tablet:py-(--edge)',
          // It is plain to see when it opens, but not when F6 leads back to it.
          '-outline-offset-2 not-data-reached:outline-none',
          contains,
          scrolling === 'everything' ? '' : finger,
        )}
      >
        <form className="contents" noValidate onSubmit={submit}>
          <h2 id={titleId} className="shrink-0 px-(--edge) text-ui-title wrap-break-word">
            {title}
          </h2>
          <div
            ref={text}
            // No stop of the keyboard any more, it still keeps the focus that it has.
            tabIndex={scrolling === 'text' ? 0 : -1}
            {...(scrolling === 'text'
              ? { role: 'group', 'aria-labelledby': titleId, 'data-scrolls': true }
              : {})}
            className={classes(
              'mt-2 border-y px-(--edge) py-2 wrap-break-word focus-visible:-outline-offset-2',
              TEXT[scrolling],
              scrolling === 'nothing' ? finger : '',
              scrolling === 'text' ? contains : '',
            )}
          >
            <div id={textId}>{children}</div>
          </div>
          {/* On a phone they fill their line, also where they need one each. */}
          <div
            {...KEPT_FREE}
            className="mt-4 flex shrink-0 flex-wrap justify-end gap-3 px-(--edge) max-tablet:*:grow"
          >
            <Button ref={wayOut} onPress={onClose}>
              {dismiss}
            </Button>
            {action !== undefined &&
              (warns ? (
                <Button
                  kind="irreversible"
                  onPress={() => {
                    action.onPress(onClose);
                  }}
                >
                  {action.label}
                </Button>
              ) : (
                <Button kind="primary" type="submit">
                  {action.label}
                </Button>
              ))}
          </div>
        </form>
      </AriaDialog>
    </Modal>
  );
}

interface DialogProps extends SurfaceProps {
  /** The button that opens it. */
  readonly trigger: ReactElement;
  /**
   * Called as it opens, to begin afresh: whoever holds what was typed holds it longer than the
   * dialog, which can close in many ways.
   */
  readonly onOpen?: () => void;
}

/**
 * A dialog and the button that opens it (docs/ux/components.md#dialog-and-sheet), on phones a sheet
 * from below. It takes the page away, so it is only for what cannot stand on the page and for what
 * nothing can undo.
 */
export function Dialog({ trigger, onOpen, ...props }: DialogProps) {
  const [isOpen, setIsOpen] = useOpen();
  const wayOut = useRef<HTMLButtonElement>(null);
  return (
    <DialogTrigger
      isOpen={isOpen}
      // From React Aria: the button, Escape, a press beside it, the hidden button of a screen reader.
      onOpenChange={(opens) => {
        if (!opens && props.keepsInput === true) {
          // With its ring also after a press: it is the only answer to it.
          wayOut.current?.focus({ focusVisible: true });
          return;
        }
        if (opens) onOpen?.();
        setIsOpen(opens);
      }}
    >
      {trigger}
      <ModalOverlay
        ref={focusBack}
        isDismissable
        // As high as the page: what is fixed to the window ends above the bars of Safari on iOS.
        className={classes(
          'absolute start-0 top-0 z-dialog h-(--page-height) w-full overflow-clip bg-scrim transition-opacity data-entering:opacity-0',
          MOVES,
        )}
      >
        {/* The part of the window that no on-screen keyboard covers, without what a phone that lies
            on its side cuts out of it. */}
        <div className="sticky top-0 flex h-(--visual-viewport-height) justify-center tablet:px-[max(16px,env(safe-area-inset-left),env(safe-area-inset-right))] tablet:py-[16px]">
          <InDialog value>
            <Surface
              {...props}
              wayOut={wayOut}
              onClose={() => {
                setIsOpen(false);
              }}
            />
          </InDialog>
        </div>
      </ModalOverlay>
    </DialogTrigger>
  );
}
