import type { ReactNode } from 'react';
import { Link } from 'react-aria-components/Link';
import { buttonLook } from './button-look.ts';

interface ButtonLinkProps {
  /** An address inside the app; the app's router takes it over (React Aria's RouterProvider). */
  readonly href: string;
  readonly children: ReactNode;
}

/**
 * A link with the look of the primary button (docs/ux/components.md#buttons), for a main action that
 * leads to another address: it opens in a new tab like any link, and a screen reader says “link”.
 */
export function ButtonLink({ href, children }: ButtonLinkProps) {
  return (
    <Link href={href} className={buttonLook('primary', 'default')}>
      {children}
    </Link>
  );
}
