// The service worker of the slow visits (M00-07b): it holds back the script of the page, because the
// host cannot answer slowly. How long is in its own address, which main.ts gives it. The build makes
// it `/slow-visit/worker.js` (vite.config.ts).
declare const self: ServiceWorkerGlobalScope;

const hold = Number(new URL(self.location.href).searchParams.get('hold'));

self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (!event.request.url.endsWith('/slow-visit/arrival.js')) return;
  event.respondWith(
    new Promise((resolve) => setTimeout(resolve, hold)).then(() => fetch(event.request)),
  );
});
