import { Trans, useLingui } from '@lingui/react/macro';
import { formattingLocale, localeName, type UiLocale } from '@scholion/i18n';
import { useId, useState } from 'react';
import { Button, ListBox, ListBoxItem, Popover, Select } from 'react-aria-components';
import { chooseLanguage } from './ui-language.ts';

/** The language a screen reader reads the name in: the language itself, for pseudo-locales English. */
const spokenIn = (locale: UiLocale): string => formattingLocale(locale, []);

interface LanguageChoiceProps {
  readonly available: readonly UiLocale[];
  /** The page starts in English because the visitor's language did not load. */
  readonly missing: boolean;
}

/** “Language: Deutsch”: the languages of the interface, each in its own words. */
export function LanguageChoice({ available, missing }: LanguageChoiceProps) {
  const { i18n } = useLingui();
  const [failed, setFailed] = useState(missing);
  const [chosen, setChosen] = useState<UiLocale>();
  const [label, value, listLabel, problem] = [useId(), useId(), useId(), useId()];
  const current = available.find((locale) => locale === i18n.locale);

  const choose = async (locale: UiLocale): Promise<void> => {
    // Gone and back again, or a screen reader would keep quiet about a second failure.
    setFailed(false);
    const outcome = await chooseLanguage(locale);
    if (outcome === 'failed') setFailed(true);
    if (outcome === 'shown') setChosen(locale);
  };

  const labelText = (
    <Trans comment="In front of the current language of the interface, on the button that opens the list of languages: “Language: Deutsch”; also the name of that list for screen readers">
      Language:
    </Trans>
  );

  return (
    <div className="language">
      <Select
        aria-labelledby={label}
        value={i18n.locale}
        onChange={(key) => {
          const locale = available.find((candidate) => candidate === key);
          if (locale !== undefined) void choose(locale);
        }}
      >
        <Button
          aria-labelledby={`${label} ${value}`}
          {...(failed ? { 'aria-describedby': problem } : {})}
        >
          <span>
            <span id={label}>{labelText}</span>{' '}
            {current !== undefined && (
              <span id={value} lang={spokenIn(current)}>
                {localeName(current)}
              </span>
            )}
          </span>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m6 8 4 4 4-4" />
          </svg>
        </Button>
        {/* The open list makes the rest of the page inert, and Chromium takes no name from there. */}
        <Popover className="popover" placement="bottom end" offset={4} aria-labelledby={listLabel}>
          <span id={listLabel} hidden>
            {labelText}
          </span>
          <ListBox aria-labelledby={listLabel}>
            {available.map((locale) => (
              <ListBoxItem
                key={locale}
                id={locale}
                textValue={localeName(locale)}
                lang={spokenIn(locale)}
              >
                {localeName(locale)}
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                </svg>
              </ListBoxItem>
            ))}
          </ListBox>
        </Popover>
      </Select>
      {/* The focus is back on the button before the language has loaded, and its new name is silent. */}
      <p role="status" className="visually-hidden">
        {chosen !== undefined && <span lang={spokenIn(chosen)}>{localeName(chosen)}</span>}
      </p>
      {failed && (
        <p role="alert" id={problem} className="problem">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 2.5 18 17H2zM10 8v4m0 2.5v.01" />
          </svg>
          <span>
            <Trans comment="Under the button of the languages, when the texts of a language did not arrive. The page keeps its language, at the start of a visit English.">
              The language could not be loaded. Check the connection, reload the page and choose the
              language again.
            </Trans>
          </span>
        </p>
      )}
    </div>
  );
}
