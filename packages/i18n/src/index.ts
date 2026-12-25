// Interface languages, formatting per language, and sentence segmentation rules (docs/tech/i18n.md).
// The messages have an entry of their own, `@scholion/i18n/catalogs`. No domain packages.
export { createFormats, type DateStyle, type Formats } from './formats.ts';
export {
  availableLocales,
  formattingLocale,
  localeDirection,
  localeName,
  negotiateLocale,
  SOURCE_LOCALE,
  type UiLocale,
} from './locales.ts';
export {
  ATOM,
  sentenceSegmenter,
  type SegmentationOptions,
  type SentenceSegmenter,
  type SentenceSpan,
} from './segmentation/index.ts';
