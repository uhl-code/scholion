// The typefaces of the first view (docs/ux/design-system.md#typefaces).

/** The tokens its texts are set in. */
const FIRST_VIEW = ['--font-ui', '--font-writing'];

/**
 * How long the first view waits for them, counted from the start of the script. They are there much
 * sooner when the browser has them, and on a slow line nobody waits for letters.
 */
const LONGEST_WAIT_MS = 200;

/** Fetches the file of the Latin script for the first typeface of a token, which stand-ins follow. */
function load(token: string): Promise<unknown> {
  const families = getComputedStyle(document.documentElement).getPropertyValue(token);
  return document.fonts.load(`1em ${families.split(',', 1).join()}`);
}

/**
 * Brings the font files. Resolves once the first view can be shown without its lines moving when they
 * arrive, which a stand-in's other width makes them do by a few pixels, or when that takes too long;
 * without the files the stand-ins stay.
 */
export function startTypefaces(): Promise<unknown> {
  // Not in the first stylesheet: Safari paints nothing as long as the page knows a font file that has
  // not loaded.
  const loaded = import('@scholion/ui/fonts.css')
    .then(() => Promise.all(FIRST_VIEW.map(load)))
    .catch(() => undefined);
  const longEnough = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS));
  return Promise.race([loaded, longEnough]);
}
