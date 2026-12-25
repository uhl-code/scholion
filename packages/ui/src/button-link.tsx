import type { ReactNode } from 'react';
import { Link } from 'react-aria-components/Link';

interface ButtonLinkProps {
  /** An address inside the app; the app's router takes it over (React Aria's RouterProvider). */
  readonly href: string;
  readonly children: ReactNode;
}

/**
 * A link with the look of the primary button (docs/ux/components.md#buttons), for a main action that
 * leads to another address: it opens in a new tab like any link, and a screen reader says “link”.
 * In forced colours the tokens are the system's own colours; left to the browser, it would draw the
 * text on a plate of the text's own colour. There the overlays would hide it too, so a line under
 * the text shows the states.
 */
export function ButtonLink({ href, children }: ButtonLinkProps) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-9 items-center rounded-button bg-lapis px-4 py-1 text-ui-body font-medium text-on-lapis transition-transform duration-press ease-move motion-reduce:transition-none data-hovered:bg-linear-[var(--color-hover),var(--color-hover)] data-pressed:translate-y-px data-pressed:bg-linear-[var(--color-pressed),var(--color-pressed)] pointer-coarse:min-h-11 forced-colors:forced-color-adjust-none forced-colors:bg-none! forced-colors:data-hovered:underline forced-colors:data-pressed:underline"
    >
      {children}
    </Link>
  );
}
