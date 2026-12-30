// The list that the build writes into `/sw.js`, on a line of its own (apps/web/config/service-worker.ts,
// ADR-0018). Kept free of Playwright so that unit tests cover it.
import { z } from 'zod';

const VERSION = z.strictObject({
  id: z.string().regex(/^[\da-f]{16}$/),
  /** The address of each file with its hash, as in `integrity`. */
  files: z.record(z.string().startsWith('/'), z.string().regex(/^sha256-[\w+/]{43}=$/)),
});
export type Version = z.infer<typeof VERSION>;

const LINE = /^const __VERSION__ = (.*);$/m;

/** The version that a service worker keeps. */
export function listedIn(serviceWorker: string): Version {
  const [, list] = LINE.exec(serviceWorker) ?? [];
  if (list === undefined) throw new Error('/sw.js has no line with its list');
  return VERSION.parse(JSON.parse(list));
}

/** The same service worker for another version. */
export const withList = (serviceWorker: string, version: Version): string =>
  serviceWorker.replace(
    LINE,
    () => `const __VERSION__ = ${JSON.stringify(VERSION.parse(version))};`,
  );
