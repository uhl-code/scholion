// Dates, numbers, lists and sorting for one language, all through Intl (I18N-04; docs/tech/i18n.md).
// Two languages need one each: that of the interface (`formattingLocale`) and that of the work, which
// for example sorts its bibliography.

const DATE_STYLES = {
  /** 12/24/26, 24.12.26 */
  short: { dateStyle: 'short' },
  /** Dec 24, 2026, 24.12.2026 */
  medium: { dateStyle: 'medium' },
  /** December 24, 2026, 24. Dezember 2026 */
  long: { dateStyle: 'long' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DateStyle = keyof typeof DATE_STYLES;

/** Functions without `this`, so that one can be handed on alone: `titles.sort(formats.compare)`. */
export interface Formats {
  readonly date: (value: Date, style?: DateStyle) => string;
  /** Hours and minutes, in the 12 or 24 hours of the region. */
  readonly time: (value: Date) => string;
  readonly number: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** “a, b, and c”; with `disjunction` “a, b, or c”. */
  readonly list: (items: readonly string[], type?: 'conjunction' | 'disjunction') => string;
  /** The order of a sorted list; numbers in a text count as numbers, so § 9 stands before § 10. */
  readonly compare: (a: string, b: string) => number;
}

/** Making an Intl object takes far longer than using it, so each is made once. */
function once<K, V>(make: (key: K) => V): (key: K) => V {
  const made = new Map<string, V>();
  return (key) => {
    const name = JSON.stringify(key);
    const value = made.get(name) ?? make(key);
    made.set(name, value);
    return value;
  };
}

/**
 * @param locale a language tag that `Intl` takes, such as `de-AT`
 * @param timeZone an IANA name; the time zone of the device by default
 */
export function createFormats(locale: string, timeZone?: string): Formats {
  const zone = timeZone === undefined ? {} : { timeZone };
  const dates = once(
    (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...options, ...zone }),
  );
  const numbers = once(
    (options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options),
  );
  const lists = once(
    (type: 'conjunction' | 'disjunction') => new Intl.ListFormat(locale, { type }),
  );
  const collators = once((options: Intl.CollatorOptions) => new Intl.Collator(locale, options));

  return {
    date: (value, style = 'medium') => dates(DATE_STYLES[style]).format(value),
    time: (value) => dates({ timeStyle: 'short' }).format(value),
    number: (value, options = {}) => numbers(options).format(value),
    list: (items, type = 'conjunction') => lists(type).format(items),
    compare: (a, b) => collators({ numeric: true }).compare(a, b),
  };
}
