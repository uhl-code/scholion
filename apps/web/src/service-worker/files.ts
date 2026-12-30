// Which files the service worker keeps and what it answers (docs/tech/platforms-release.md#web-app-pwa).
// Only files of the app, named in the list the build writes into the service worker
// (config/service-worker.ts) — never anything a user made (docs/tech/encryption.md).

import type { Version } from './contract.ts';

/** The address of the page, which answers for every address inside the app. */
export const PAGE = '/';
/** Names here come from the content, so a file never changes behind its name. */
const NAMED_BY_CONTENT = '/assets/';
/** Cloudflare's own pages, such as the one that reports how a connection is encrypted. */
const HOST_PAGES = '/cdn-cgi/';

const CACHE = 'app-';
/** Remembers which version answers, across the lives of the service worker. */
const STATE = 'state';
const IN_USE = '/version-in-use';

const cacheOf = (id: string): string => CACHE + id;

/**
 * Loads every file of the version and keeps them together. Either all of them arrive, each with the
 * content of the build, or this fails and the browser tries again on the next visit: a deployment
 * in the middle would otherwise mix two versions. Nothing is taken over from an earlier version: its
 * copies have the headers of their time, and whoever once got a script into a page could have put
 * something else in their place.
 */
export async function keep({ id, files }: Version, caches: CacheStorage): Promise<void> {
  const name = cacheOf(id);
  const cache = await caches.open(name);
  await Promise.all(
    Object.entries(files).map(async ([address, integrity]) => {
      // Past the browser's HTTP cache, which may hold an old page, or a 404 for a year.
      const response = await fetch(address, { cache: 'reload', integrity, priority: 'low' });
      // A redirected answer may not stand for a page.
      if (!response.ok || response.redirected) {
        throw new Error(`${address} answered ${String(response.status)}`);
      }
      await cache.put(address, response);
    }),
  );
  // A cache that someone has deleted meanwhile takes files without a word, and nobody finds them.
  const kept = await (await caches.open(name)).keys();
  if (kept.length < Object.keys(files).length) throw new Error('the kept files are gone');
}

/**
 * From now on this version answers. The one before it stays: a page that was open during the change
 * still loads parts of it. All older ones go, also those that never came into use. A newer one, which
 * the browser may just be loading, is not touched: the names come in the order of their making.
 */
export async function takeOver({ id }: Version, caches: CacheStorage): Promise<void> {
  const state = await caches.open(STATE);
  const before = await (await state.match(IN_USE))?.text();
  await state.put(IN_USE, new Response(id));
  const versions = (await caches.keys()).filter((name) => name.startsWith(CACHE));
  const older = versions.slice(0, Math.max(0, versions.indexOf(cacheOf(id))));
  await Promise.all(
    older
      .filter((name) => before === undefined || name !== cacheOf(before))
      .map((name) => caches.delete(name)),
  );
}

/**
 * The address of the file that answers a request, or undefined when the request goes to the network
 * as if there were no service worker.
 */
export function fileFor(
  request: Pick<Request, 'method' | 'mode' | 'url'>,
  origin: string,
  { files }: Version,
): string | undefined {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== origin) return undefined;
  const { pathname } = url;
  if (Object.hasOwn(files, pathname) || pathname.startsWith(NAMED_BY_CONTENT)) return pathname;
  // A step to any other address opens the app, which knows its addresses itself.
  return request.mode === 'navigate' && !pathname.startsWith(HOST_PAGES) ? PAGE : undefined;
}

/** The kept file, of this version or the one before, or else what the network has. */
export async function answer(
  address: string,
  request: Request,
  { id }: Version,
  caches: CacheStorage,
): Promise<Response> {
  const cache = await caches.open(cacheOf(id));
  return (
    (await cache.match(address)) ??
    (address.startsWith(NAMED_BY_CONTENT) ? await caches.match(address) : undefined) ??
    // The browser has thrown the file away.
    fetch(request)
  );
}
