import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { UiLocale } from '@scholion/i18n';
import { LeaveProvider, Toasts } from '@scholion/ui';
import { RouterProvider } from '@tanstack/react-router';
import { LucideProvider } from 'lucide-react';
import { StrictMode, useCallback, useEffect, useId, useState } from 'react';
// The one part of React Aria that has no entry point of its own (docs/tech/architecture.md).
import { RouterProvider as AriaRouterProvider } from 'react-aria-components';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components/I18nProvider';
import { flushSync } from 'react-dom';
import { LanguageChoice, LanguageProblem } from './language-choice.tsx';
import type { AppRouter } from './routes.ts';
import { AppBar } from './shell/app-bar.tsx';
import { AppFrame } from './shell/app-frame.tsx';
import { UpdateNotice } from './update-notice.tsx';
import type { Updates } from './updates.ts';

interface AppProps {
  /** Has loaded the first address, or the first frame would be empty. */
  readonly router: AppRouter;
  readonly languages: readonly UiLocale[];
  /** The visitor's language did not load, and the page is in English instead. */
  readonly languageMissing: boolean;
  /** None where the browser keeps nothing for offline use. */
  readonly updates?: Updates | undefined;
}

/**
 * After a step inside the app the focus goes to the heading of the new view, as a new page would
 * start: a screen reader reads it, and Tab goes on from there. The control that was pressed is gone.
 */
function focusNewView(router: AppRouter): () => void {
  return router.subscribe('onRendered', ({ fromLocation, pathChanged }) => {
    if (fromLocation === undefined || !pathChanged) return;
    const heading = document.querySelector('main')?.querySelector('h1');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  });
}

function Shell({ router, languages, languageMissing, updates }: AppProps) {
  const { i18n: current, t } = useLingui();
  const [languageFailed, setLanguageFailed] = useState(languageMissing);
  const problem = useId();
  useEffect(() => focusNewView(router), [router]);
  // Closed before the new view appears (`flushSync`), or its heading could not take the focus from
  // behind an open list and the button of that list would get it back.
  const onLeave = useCallback(
    (close: () => void) =>
      router.subscribe('onBeforeNavigate', () => {
        flushSync(close);
      }),
    [router],
  );
  return (
    // React Aria asks Intl for the direction of its popovers and keys, and WebKit's Intl does not
    // know the pseudo-locale.
    <AriaI18nProvider locale={current.locale === 'ar-XB' ? 'ar' : current.locale}>
      {/* The links of React Aria's components stay inside the app. */}
      <AriaRouterProvider navigate={(href) => void router.navigate({ href })}>
        <LeaveProvider onLeave={onLeave}>
          <AppFrame
            bar={
              <AppBar notice={updates && <UpdateNotice updates={updates} />}>
                <LanguageChoice
                  available={languages}
                  problem={languageFailed ? problem : undefined}
                  onFailed={setLanguageFailed}
                />
              </AppBar>
            }
            toasts={
              <Toasts
                label={t({
                  message: 'Notifications',
                  comment: 'The place of messages such as “Block deleted”, read out before them',
                })}
              />
            }
          >
            {languageFailed && <LanguageProblem id={problem} />}
            <RouterProvider router={router} />
          </AppFrame>
        </LeaveProvider>
      </AriaRouterProvider>
    </AriaI18nProvider>
  );
}

export function App(props: AppProps) {
  return (
    <StrictMode>
      <I18nProvider i18n={i18n}>
        {/* Every icon with the same line, whatever its size (docs/ux/design-system.md#icons). */}
        <LucideProvider size="1rem" strokeWidth={1.5} nonScalingStroke>
          <Shell {...props} />
        </LucideProvider>
      </I18nProvider>
    </StrictMode>
  );
}
