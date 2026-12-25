import { describe, expect, it } from 'vitest';
import { createFormats } from '../formats.ts';
import { FORMAT_SAMPLES, formatSamples } from './formats.ts';

describe('formats in a browser', () => {
  it.each(Object.entries(FORMAT_SAMPLES))(
    'I18N-04 formats dates, numbers and lists per locale: %s',
    (locale, expected) => {
      expect(formatSamples(createFormats(locale, 'UTC'))).toEqual(expected);
    },
  );
});
