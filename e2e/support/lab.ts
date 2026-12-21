// The spike lab's production build, served next to the web app for the end-to-end tests of its
// outliner and prose pages (e2e/lab/, M00-11c and M00-11a) and the measurement of typing on the
// latter (e2e/perf/prose-typing.spec.ts). M00-16 removes it with the spikes.

/** A port of its own: 4390 serves the web app, 4391 the browser container, 4392 the deployment test. */
export const LAB_PORT = 4393;
export const LAB_ORIGIN = `http://127.0.0.1:${String(LAB_PORT)}`;
