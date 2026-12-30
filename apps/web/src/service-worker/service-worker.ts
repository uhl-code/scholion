// The service worker: starts the app without a network and keeps each version whole
// (docs/tech/platforms-release.md#web-app-pwa, ADR-0018). The build makes it `/sw.js`
// (config/service-worker.ts).
import { TAKE_OVER, type Version } from './contract.ts';
import { answer, fileFor, keep, PAGE, takeOver } from './files.ts';

declare const self: ServiceWorkerGlobalScope;
/** Written in by the build. */
declare const __VERSION__: Version;

const version = __VERSION__;

self.addEventListener('install', (event) => {
  event.waitUntil(keep(version, self.caches));
});

// Only a person's own step lets a new version in while the app is open (PLT-05): the button of the
// page, or a reload (below).
self.addEventListener('message', (event) => {
  if (event.data === TAKE_OVER) event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    takeOver(version, self.caches)
      // The page of the first visit too, which then no longer needs the network for the rest.
      .then(() => self.clients.claim()),
  );
});

/** Let in for a reload already: a page never reloads in a circle, whatever becomes of it. */
let letIn: ServiceWorker | undefined;

/**
 * Whoever reloads the only window gets the version that waits. Browsers go on with the old one, and
 * if that one does not start, there is no button to leave it with. The version that waits comes into
 * use once this answer is out, so the answer is an empty page that loads the address again.
 */
async function newerFirst(page: Promise<Response>): Promise<Response> {
  const { waiting } = self.registration;
  if (!waiting || waiting === letIn) return page;
  // The window that reloads is still one of them.
  if ((await self.clients.matchAll({ type: 'window' })).length > 1) return page;
  letIn = waiting;
  waiting.postMessage(TAKE_OVER);
  const headers = new Headers((await page).headers);
  headers.delete('content-length');
  headers.set('refresh', '0');
  // eslint-disable-next-line lingui/no-unlocalized-strings -- no text: without it Firefox warns about its quirks mode
  return new Response('<!doctype html>', { headers });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const address = fileFor(request, self.location.origin, version);
  if (address === undefined) return;
  const file = answer(address, request, version, self.caches);
  event.respondWith(request.mode === 'navigate' && address === PAGE ? newerFirst(file) : file);
});
