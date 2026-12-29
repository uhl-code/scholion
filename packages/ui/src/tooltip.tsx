import { type ReactElement, type ReactNode, useContext, useEffect, useState } from 'react';
import {
  Tooltip as AriaTooltip,
  TooltipContext,
  TooltipTrigger,
  TooltipTriggerStateContext,
} from 'react-aria-components/Tooltip';
import { useSlottedContext } from 'react-aria-components/slots';
import { classes } from './classes.ts';

/**
 * Shows an open tooltip two frames late. A focus on something outside the window scrolls it into
 * view, and React Aria closes a tooltip that it shows already when the page scrolls: whoever tabbed
 * to such a button never saw its tooltip.
 */
function AfterScroll({ children }: { readonly children: ReactNode }) {
  const isOpen = useContext(TooltipTriggerStateContext)?.isOpen === true;
  const triggerRef = useSlottedContext(TooltipContext)?.triggerRef;
  const [isSettled, setIsSettled] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    // WebKit scrolls to a focus in its own time, sometimes frames later. Now that it is in view
    // already, nothing is left to scroll. Not under the pointer, which the page would slip away from.
    const trigger = triggerRef?.current;
    if (trigger?.matches(':focus-visible:not(:hover)') === true) {
      trigger.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setIsSettled(true);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      setIsSettled(false);
    };
  }, [isOpen, triggerRef]);
  // A tooltip that closes stays until it has faded out.
  return isOpen && !isSettled ? null : children;
}

/**
 * The bubble, also for the gallery, which holds one open. In forced colours the browser would draw
 * the text on a plate of the text's own colour, so the bubble keeps the system colours of its tokens.
 */
export const TOOLTIP_LOOK = classes(
  'max-w-[280px] rounded-chip border border-transparent bg-ink px-2 py-1 text-ui-small wrap-break-word text-vellum forced-colors:forced-color-adjust-none',
);

/** Closes the tooltip around the calling component, for a press of its button. */
export function useCloseTooltip(): () => void {
  const state = useContext(TooltipTriggerStateContext);
  return () => state?.close(true);
}

interface WithTooltipProps {
  /** Text only: nobody can reach a control in a tooltip. */
  readonly tooltip: ReactNode;
  /** The button that it explains, whose name says the same; a press calls `useCloseTooltip`. */
  readonly children: ReactElement;
}

/**
 * A tooltip (docs/ux/components.md#tooltip): after 400 ms under the pointer, at once from one button
 * to the next and with keyboard focus; Escape closes it. A finger never opens one, and a screen
 * reader does not meet it, so it only repeats what the button's name says.
 */
export function WithTooltip({ tooltip, children }: WithTooltipProps) {
  return (
    // `shouldCloseOnPress` would close it at any key, even at the Ctrl that begins a zoom.
    <TooltipTrigger delay={400} shouldCloseOnPress={false}>
      {children}
      <AfterScroll>
        <AriaTooltip
          // The focus ring takes four of them.
          offset={8}
          className={classes(
            TOOLTIP_LOOK,
            // React Aria writes a layer of its own on the element.
            'z-tooltip! transition-opacity duration-state ease-enter motion-reduce:transition-none data-entering:opacity-0 data-exiting:opacity-0 data-exiting:ease-leave',
          )}
          render={(box) => <div {...box} aria-hidden="true" />}
        >
          {tooltip}
        </AriaTooltip>
      </AfterScroll>
    </TooltipTrigger>
  );
}
