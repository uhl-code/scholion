import { APP_NAME } from '@scholion/core';
import { AppMark } from '@scholion/ui';
import type { ReactNode } from 'react';

/**
 * The bar while no project is open: the mark, the name and the controls at its end. index.html
 * has the same mark and name for the first paint; a test keeps the two alike.
 */
export function AppBar({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 py-1 ps-4 pe-2 tablet:pe-3">
      {/* As high as the bar inside its padding: 48 px, for a finger 52. */}
      <div className="flex min-h-10 items-center gap-3 pointer-coarse:min-h-11">
        <AppMark />
        <span className="font-medium">{APP_NAME}</span>
      </div>
      {/* On a line of their own only where their longest word does not fit beside the name: large
          text on a small phone. */}
      <div className="min-w-min flex-1 py-1 pointer-coarse:py-0">{children}</div>
    </div>
  );
}
