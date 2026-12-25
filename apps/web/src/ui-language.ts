// The language of the interface: the visitor's choice, or else what the browser asks for
// (docs/tech/i18n.md, "UI translation"). It sets Lingui, and `lang` and `dir` of the page.
import { i18n } from '@lingui/core';
import {
  formattingLocale,
  localeDirection,
  negotiateLocale,
  SOURCE_LOCALE,
  type UiLocale,
} from '@scholion/i18n';
import { loadMessages } from '@scholion/i18n/catalogs';

/** Read before the first text appears, which only this storage allows; it holds a language tag. */
const STORAGE_KEY = 'scholion.ui-language';

/** Browsers that block storage throw on every access; the choice then lasts for the visit. */
function storedChoice(available: readonly UiLocale[]): UiLocale | undefined {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    // A list of known values is the whole schema, so nothing else gets past this line.
    return available.find((locale) => locale === stored);
  } catch {
    return undefined;
  }
}

function storeChoice(locale: UiLocale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // See storedChoice: the language has changed all the same.
  }
}

let latestRequest = 0;

/**
 * `overtaken`: another language was asked for in the meantime, which now decides what is shown.
 * `failed`: the messages did not arrive, and the page keeps its language.
 */
type Outcome = 'shown' | 'overtaken' | 'failed';

async function showLanguage(locale: UiLocale): Promise<Outcome> {
  latestRequest += 1;
  const request = latestRequest;
  const messages = await loadMessages(locale).catch(() => undefined);
  if (request !== latestRequest) return 'overtaken';
  if (messages === undefined) return 'failed';
  const page = document.documentElement;
  page.lang = locale;
  page.dir = localeDirection(locale);
  i18n.loadAndActivate({
    locale,
    locales: formattingLocale(locale, navigator.languages),
    messages,
  });
  return 'shown';
}

/**
 * The language of a visit's first screen. `english-instead`: the wanted one did not load. `failed`:
 * English did not load either, so there is no text to show.
 */
export async function startLanguage(
  available: readonly UiLocale[],
): Promise<'shown' | 'english-instead' | 'failed'> {
  const wanted = storedChoice(available) ?? negotiateLocale(navigator.languages, available);
  if ((await showLanguage(wanted)) !== 'failed') return 'shown';
  return (await showLanguage(SOURCE_LOCALE)) === 'failed' ? 'failed' : 'english-instead';
}

/** The visitor chose a language: shows it and keeps the choice for the next visits. */
export async function chooseLanguage(locale: UiLocale): Promise<Outcome> {
  const outcome = await showLanguage(locale);
  if (outcome === 'shown') storeChoice(locale);
  return outcome;
}
