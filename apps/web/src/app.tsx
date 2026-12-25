import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { UiLocale } from '@scholion/i18n';
import { LucideProvider } from 'lucide-react';
import { StrictMode, useId, useState } from 'react';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components';
import { LanguageChoice, LanguageProblem } from './language-choice.tsx';
import { AppBar } from './shell/app-bar.tsx';
import { AppFrame } from './shell/app-frame.tsx';
import { FirstRun } from './shell/first-run.tsx';

interface AppProps {
  readonly languages: readonly UiLocale[];
  /** The visitor's language did not load, and the page is in English instead. */
  readonly languageMissing: boolean;
}

function Shell({ languages, languageMissing }: AppProps) {
  const { i18n: current } = useLingui();
  const [languageFailed, setLanguageFailed] = useState(languageMissing);
  const problem = useId();
  return (
    // React Aria asks Intl for the direction of its popovers and keys, and WebKit's Intl does not
    // know the pseudo-locale.
    <AriaI18nProvider locale={current.locale === 'ar-XB' ? 'ar' : current.locale}>
      <AppFrame
        bar={
          <AppBar>
            <LanguageChoice
              available={languages}
              problem={languageFailed ? problem : undefined}
              onFailed={setLanguageFailed}
            />
          </AppBar>
        }
      >
        {languageFailed && <LanguageProblem id={problem} />}
        <FirstRun />
      </AppFrame>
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
