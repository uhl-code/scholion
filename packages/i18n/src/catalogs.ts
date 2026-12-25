// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- an ambient module cannot be imported, and every package that uses this one needs the declaration
/// <reference path="./build.d.ts" />
// `@scholion/i18n/catalogs`: the compiled messages of each language, loaded when it is chosen. An
// entry of its own, because only a build with Lingui's plugin can read the .po files. It compiles
// them, and the build of the app refuses one with a message missing (apps/web/config/messages.ts).
import type { Messages } from '@lingui/core';
import {
  PSEUDO_LOCALES,
  type PseudoLocale,
  SOURCE_LOCALE,
  type TranslatedLocale,
  type UiLocale,
} from './locales.ts';

const CATALOGS: Readonly<Record<TranslatedLocale, () => Promise<{ messages: Messages }>>> = {
  en: () => import('../locales/en/messages.po'),
  de: () => import('../locales/de/messages.po'),
};

const isPseudoLocale = (locale: UiLocale): locale is PseudoLocale =>
  PSEUDO_LOCALES.some((pseudo) => pseudo === locale);

export async function loadMessages(locale: UiLocale): Promise<Messages> {
  if (!isPseudoLocale(locale)) return (await CATALOGS[locale]()).messages;
  const [{ messages }, { pseudoMessages }] = await Promise.all([
    CATALOGS[SOURCE_LOCALE](),
    import('./pseudo.ts'),
  ]);
  return pseudoMessages(messages, locale);
}
