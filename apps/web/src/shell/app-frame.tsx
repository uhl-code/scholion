import { REGION, useRegionKeys } from '@scholion/ui';
import type { ReactNode } from 'react';

interface AppFrameProps {
  /** Contents of the bar at the top; the bar brings its height and its margins. */
  readonly bar: ReactNode;
  /** The outline: a landmark with a name, marked as a `REGION`. Beside the page from 1024 px on. */
  readonly sidebar?: ReactNode;
  /** What belongs to the selection, marked like the outline. Beside the page from 1024 px on. */
  readonly inspector?: ReactNode;
  /** The views on a phone: a landmark with a name. At the lower edge below 600 px. */
  readonly navigation?: ReactNode;
  /** The place of the toasts, above the navigation. */
  readonly toasts?: ReactNode;
  /** The view itself, on the surface of the page. */
  readonly children: ReactNode;
}

/**
 * The regions of the app and where they stand at each width
 * (docs/ux/principles-and-layout.md#breakpoints-and-layouts). The document scrolls, as on any page;
 * bar, panes and navigation stay in place. A region without content takes no room. F6 goes round
 * them, without the bar.
 */
export function AppFrame({ bar, sidebar, inspector, navigation, toasts, children }: AppFrameProps) {
  useRegionKeys();
  return (
    <div
      className={
        navigation === undefined
          ? 'flex min-h-dvh'
          : 'flex min-h-dvh max-tablet:[--below-toasts:56px]'
      }
    >
      {sidebar !== undefined && (
        <div className="sticky top-0 hidden h-dvh w-[264px] shrink-0 overflow-y-auto desktop:block">
          {sidebar}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* In a low window — a phone held sideways, or text at twice its size — the bar scrolls
            away with the page, of which it would otherwise cover too much. */}
        <header className="relative top-0 z-bar bg-gesso px-safe pt-[env(safe-area-inset-top)] after:absolute after:inset-x-0 after:bottom-0 after:border-b after:border-bar-border tall:sticky">
          {bar}
        </header>
        <main
          {...REGION}
          className={
            navigation === undefined
              ? 'flex flex-1 flex-col bg-vellum px-safe pb-[env(safe-area-inset-bottom)] focus-visible:-outline-offset-2'
              : 'flex flex-1 flex-col bg-vellum px-safe focus-visible:-outline-offset-2 tablet:pb-[env(safe-area-inset-bottom)]'
          }
        >
          {children}
        </main>
        {navigation !== undefined && (
          <div className="sticky bottom-0 z-bar bg-gesso pb-[env(safe-area-inset-bottom)] tablet:hidden">
            {navigation}
          </div>
        )}
      </div>
      {inspector !== undefined && (
        <div className="sticky top-0 hidden h-dvh w-[340px] shrink-0 overflow-y-auto desktop:block">
          {inspector}
        </div>
      )}
      {toasts}
    </div>
  );
}
