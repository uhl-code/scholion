import { APP_NAME } from '@scholion/core';
import { AppMark } from '@scholion/ui';
import type { ReactNode } from 'react';

interface AppBarProps {
  /** What the app has to say, in front of the controls. */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/**
 * The bar while no project is open: the mark, the name and the controls at its end. index.html
 * has the same mark and name for the first paint; a test keeps the two alike.
 */
export function AppBar({ notice, children }: AppBarProps) {
  return (
    // A container, so that what stands in it can go by its room at the size of the text (`@[…rem]`).
    <div className="@container flex flex-wrap items-start gap-x-3 py-1 ps-[16px] pe-[8px] tablet:pe-[12px]">
      {/* As high as the bar inside its padding: 48 px, for a finger 52. */}
      <div className="flex min-h-10 items-center gap-3 pointer-coarse:min-h-11">
        <AppMark />
        <span className="font-medium">{APP_NAME}</span>
      </div>
      {/* As wide as their longest word and then as the bar leaves room: on a line of their own only
          where that word does not fit beside the name, with large text on a small phone. */}
      <div className="flex w-min min-w-0 grow flex-wrap items-start justify-end gap-2 py-1 pointer-coarse:py-0">
        {notice}
        {/* The words of the controls wrap before the notice needs a line of its own. */}
        <div className="flex w-min max-w-max grow justify-end">{children}</div>
      </div>
    </div>
  );
}
