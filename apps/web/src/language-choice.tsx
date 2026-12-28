import { Trans, useLingui } from '@lingui/react/macro';
import { formattingLocale, localeName, type UiLocale } from '@scholion/i18n';
import { Button, Select } from '@scholion/ui';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { chooseLanguage } from './ui-language.ts';

/** The language a screen reader reads the name in: the language itself, for pseudo-locales English. */
const spokenIn = (locale: UiLocale): string => formattingLocale(locale, []);

interface LanguageChoiceProps {
  readonly available: readonly UiLocale[];
  /** The ID of the message that a language did not load, while it is on the page. */
  readonly problem: string | undefined;
  readonly onFailed: (failed: boolean) => void;
}

/** “Language: Deutsch”: the languages of the interface, each in its own words. */
export function LanguageChoice({ available, problem, onFailed }: LanguageChoiceProps) {
  const { i18n } = useLingui();
  const [chosen, setChosen] = useState<UiLocale>();

  const choose = async (locale: UiLocale): Promise<void> => {
    // Gone and back again, or a screen reader would keep quiet about a second failure.
    onFailed(false);
    const outcome = await chooseLanguage(locale);
    if (outcome === 'failed') onFailed(true);
    if (outcome === 'shown') setChosen(locale);
  };

  return (
    <div className="flex flex-col items-end">
      <Select
        label={
          <Trans comment="In front of the current language of the interface, on the button that opens the list of languages: “Language: Deutsch”; also the name of that list for screen readers">
            Language:
          </Trans>
        }
        options={available.map((locale) => ({
          value: locale,
          label: localeName(locale),
          lang: spokenIn(locale),
        }))}
        value={available.find((locale) => locale === i18n.locale) ?? 'en'}
        onChange={(locale) => void choose(locale)}
        align="end"
        aria-describedby={problem}
      />
      {/* The focus is back on the button before the language has loaded, and its new name is silent. */}
      <p role="status" className="sr-only">
        {chosen !== undefined && <span lang={spokenIn(chosen)}>{localeName(chosen)}</span>}
      </p>
    </div>
  );
}

/**
 * Says at the top of the page that a language did not load: in the bar it would take the room of
 * the page. The control that the message is about names it as its description.
 */
export function LanguageProblem({ id }: { readonly id: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-[16px] pt-4 text-ui-small tablet:px-[32px]">
      <p role="alert" id={id} className="flex max-w-[560px] gap-2 text-rubric">
        <TriangleAlert className="shrink-0" />
        <span>
          <Trans comment="At the top of the page, when the texts of a language did not arrive. The page keeps its language, at the start of a visit English.">
            The language could not be loaded. Check the connection, reload the page and choose the
            language again.
          </Trans>
        </span>
      </p>
      <Button
        size="compact"
        onPress={() => {
          location.reload();
        }}
      >
        <Trans comment="Button beside the message that the texts of a language did not arrive">
          Reload the page
        </Trans>
      </Button>
    </div>
  );
}
