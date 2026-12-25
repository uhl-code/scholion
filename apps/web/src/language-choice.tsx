import { Trans, useLingui } from '@lingui/react/macro';
import { formattingLocale, localeName, type UiLocale } from '@scholion/i18n';
import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from 'react-aria-components/Button';
import { ListBox, ListBoxItem } from 'react-aria-components/ListBox';
import { Popover } from 'react-aria-components/Popover';
import { Select } from 'react-aria-components/Select';
import { flushSync } from 'react-dom';
import type { AppRouter } from './routes.ts';
import { chooseLanguage } from './ui-language.ts';

/** The language a screen reader reads the name in: the language itself, for pseudo-locales English. */
const spokenIn = (locale: UiLocale): string => formattingLocale(locale, []);

interface LanguageChoiceProps {
  readonly router: AppRouter;
  readonly available: readonly UiLocale[];
  /** The ID of the message that a language did not load, while it is on the page. */
  readonly problem: string | undefined;
  readonly onFailed: (failed: boolean) => void;
}

/**
 * “Language: Deutsch”: the languages of the interface, each in its own words, in the measures of
 * docs/ux/components.md ("Buttons", "Popover and menu"). In forced colours the backgrounds are
 * gone, so borders and outlines carry the states.
 */
export function LanguageChoice({ router, available, problem, onFailed }: LanguageChoiceProps) {
  const { i18n } = useLingui();
  const [chosen, setChosen] = useState<UiLocale>();
  const [open, setOpen] = useState(false);
  // While the list is open the page behind it is inert, so only the browser's own back and forward
  // change the view. The list closes before the new view appears (`flushSync`): its heading could not
  // take the focus from behind the list, and the button would get it back.
  useEffect(() => {
    if (!open) return;
    return router.subscribe('onBeforeNavigate', () => {
      flushSync(() => {
        setOpen(false);
      });
    });
  }, [open, router]);
  const [label, value, listLabel] = [useId(), useId(), useId()];
  const current = available.find((locale) => locale === i18n.locale);

  const choose = async (locale: UiLocale): Promise<void> => {
    // Gone and back again, or a screen reader would keep quiet about a second failure.
    onFailed(false);
    const outcome = await chooseLanguage(locale);
    if (outcome === 'failed') onFailed(true);
    if (outcome === 'shown') setChosen(locale);
  };

  const labelText = (
    <Trans comment="In front of the current language of the interface, on the button that opens the list of languages: “Language: Deutsch”; also the name of that list for screen readers">
      Language:
    </Trans>
  );

  return (
    // It may shrink, so that large text wraps instead of leaving the page at its start edge.
    <div className="flex min-w-0 flex-col items-end">
      <Select
        aria-labelledby={label}
        isOpen={open}
        onOpenChange={setOpen}
        value={i18n.locale}
        onChange={(key) => {
          const locale = available.find((candidate) => candidate === key);
          if (locale !== undefined) void choose(locale);
        }}
      >
        <Button
          className="flex min-h-8 items-center gap-1 rounded-button px-3 py-1 text-end text-ui-small font-medium text-ink-muted data-hovered:bg-hover data-pressed:bg-pressed not-aria-expanded:data-pressed:translate-y-px pointer-coarse:min-h-11 forced-colors:not-data-focus-visible:outline forced-colors:not-data-focus-visible:-outline-offset-1 forced-colors:not-data-focus-visible:outline-[ButtonBorder]"
          aria-labelledby={`${label} ${value}`}
          {...(problem === undefined ? {} : { 'aria-describedby': problem })}
        >
          <span>
            <span id={label}>{labelText}</span>{' '}
            {current !== undefined && (
              <span id={value} lang={spokenIn(current)}>
                {localeName(current)}
              </span>
            )}
          </span>
          <ChevronDown className="shrink-0" />
        </Button>
        {/* The open list makes the rest of the page inert, and Chromium takes no name from there. */}
        <Popover
          className="min-w-(--trigger-width) overflow-auto rounded-popover border border-raised-border bg-vellum-raised p-1 text-ink shadow-popover"
          placement="bottom end"
          offset={4}
          aria-labelledby={listLabel}
        >
          <span id={listLabel} hidden>
            {labelText}
          </span>
          <ListBox className="outline-none" aria-labelledby={listLabel}>
            {available.map((locale) => (
              <ListBoxItem
                key={locale}
                id={locale}
                className="group flex min-h-8 items-center justify-between gap-4 rounded-chip px-2 outline-0 data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-lapis data-hovered:bg-hover data-selected:bg-selected data-pressed:bg-pressed pointer-coarse:min-h-11 forced-colors:not-data-focus-visible:data-hovered:outline forced-colors:not-data-focus-visible:data-hovered:-outline-offset-1 forced-colors:not-data-focus-visible:data-hovered:outline-[Highlight] forced-colors:not-data-focus-visible:data-pressed:outline forced-colors:not-data-focus-visible:data-pressed:-outline-offset-1 forced-colors:not-data-focus-visible:data-pressed:outline-[Highlight]"
                textValue={localeName(locale)}
                lang={spokenIn(locale)}
              >
                {localeName(locale)}
                <Check className="invisible shrink-0 group-data-selected:visible" />
              </ListBoxItem>
            ))}
          </ListBox>
        </Popover>
      </Select>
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
        className="min-h-8 rounded-button border border-line-strong bg-vellum px-3 py-1 font-medium data-hovered:bg-hover data-pressed:translate-y-px data-pressed:bg-pressed pointer-coarse:min-h-11"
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
