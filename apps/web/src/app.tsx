// The placeholder page until the app shell arrives (M00-05a): the name, one promise, the language.
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { Trans, useLingui } from '@lingui/react/macro';
import { APP_NAME } from '@scholion/core';
import type { UiLocale } from '@scholion/i18n';
import { StrictMode } from 'react';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components';
import { LanguageChoice } from './language-choice.tsx';

interface AppProps {
  readonly languages: readonly UiLocale[];
  /** The visitor's language did not load, and the page is in English instead. */
  readonly languageMissing: boolean;
}

function Page({ languages, languageMissing }: AppProps) {
  const { i18n: current } = useLingui();
  return (
    // React Aria asks Intl for the direction of its popovers and keys, and WebKit's Intl does not
    // know the pseudo-locale.
    <AriaI18nProvider locale={current.locale === 'ar-XB' ? 'ar' : current.locale}>
      <header>
        <LanguageChoice available={languages} missing={languageMissing} />
      </header>
      <main>
        <h1>{APP_NAME}</h1>
        <p>
          <Trans comment="Quiet line on the first page; “this device” is the visitor’s own computer or phone">
            No account. Everything stays on this device.
          </Trans>
        </p>
      </main>
    </AriaI18nProvider>
  );
}

export function App(props: AppProps) {
  return (
    <StrictMode>
      <I18nProvider i18n={i18n}>
        <Page {...props} />
      </I18nProvider>
    </StrictMode>
  );
}
