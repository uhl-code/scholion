import { describe, expect, it } from 'vitest';
import { createFormats } from './formats.ts';
import { FORMAT_SAMPLES, formatSamples } from './testing/formats.ts';

describe('formats of a language', () => {
  it.each(Object.entries(FORMAT_SAMPLES))(
    'I18N-04 formats dates, numbers and lists per locale: %s',
    (locale, expected) => {
      expect(formatSamples(createFormats(locale, 'UTC'))).toEqual(expected);
    },
  );

  it('I18N-04 a date is the date of the given time zone', () => {
    const newYear = new Date('2026-12-31T23:30:00Z');
    expect(createFormats('de', 'Europe/Berlin').date(newYear)).toBe('01.01.2027');
    expect(createFormats('de', 'America/New_York').date(newYear)).toBe('31.12.2026');
  });

  it('I18N-04 the order of a list follows the language of the work', () => {
    // Swedish sorts ä and ö behind z.
    expect(['Ö', 'Z', 'A', 'Ä'].sort(createFormats('sv').compare)).toEqual(['A', 'Z', 'Ä', 'Ö']);
    expect(['Ö', 'Z', 'A', 'Ä'].sort(createFormats('de').compare)).toEqual(['A', 'Ä', 'Ö', 'Z']);
  });
});
