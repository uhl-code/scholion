// Arrives in place of the app's script (M00-07b): notes when the browser first painted something, and
// goes back to the page that asks what was to be seen (main.ts), where the visit began. The build makes it
// `/slow-visit/arrival.js` (vite.config.ts); it imports nothing, so that it arrives in one piece.
import type { Visit } from './visit.ts';

const KEY = 'slow-visits';
const [paint] = performance.getEntriesByName('first-contentful-paint');
const stored = sessionStorage.getItem(KEY);
if (stored !== null) {
  const visits = JSON.parse(stored) as Visit[];
  visits.push({
    page: location.pathname.split('/')[2] ?? '',
    paintedMs: paint === undefined ? null : Math.round(paint.startTime),
    scriptMs: Math.round(performance.now()),
    saw: null,
  });
  sessionStorage.setItem(KEY, JSON.stringify(visits));
}
location.replace('/slow-visit/');
