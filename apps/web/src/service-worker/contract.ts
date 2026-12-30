// What the service worker shares with the build (config/service-worker.ts) and with the pages
// (updates.ts).

/** One version of the app: every file it is made of. */
export interface Version {
  /** Changes with any of the files, with the headers they come with, and with the service worker. */
  readonly id: string;
  /** The addresses of its files, each with its hash as in `integrity="sha256-…"`. */
  readonly files: Readonly<Record<string, string>>;
}

/** What a page says to the service worker that waits: the user wants the new version now. */
export const TAKE_OVER = 'take-over';
