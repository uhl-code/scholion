// The addresses inside the app. The host serves its page for each of them
// (docs/tech/platforms-release.md#web-app-pwa): a new kind of address also needs its rules in
// public/_redirects and public/_headers, which config/deployment.test.ts checks.
import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { MissingProject, UnknownAddress } from './shell/dead-ends.tsx';
import { FirstRun } from './shell/first-run.tsx';

const root = createRootRoute({ notFoundComponent: UnknownAddress });

const routes = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: FirstRun }),
  // Nothing reads the ID yet, so nothing checks it: that comes with the deep links (M01-19).
  createRoute({
    getParentRoute: () => root,
    path: '/project/$projectId',
    component: MissingProject,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/project/$projectId/$',
    component: MissingProject,
  }),
]);

/**
 * The query of an address as flat text, which the app does not read yet. The router's own reader
 * takes each value for JSON: a link with a deeply nested one overflowed the stack in Firefox, and the
 * app did not start.
 */
const parseSearch = (query: string): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(query));
function stringifySearch(values: Record<string, string>): string {
  const query = new URLSearchParams(values).toString();
  return query === '' ? '' : `?${query}`;
}

/** @param history The browser's own, except in tests. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree: routes,
    parseSearch,
    stringifySearch,
    ...(history === undefined ? {} : { history }),
    // An address below a known one is no less unknown, and gets the same view.
    notFoundMode: 'root',
    // The router's own error page is English and unstyled. The app gets one for each view in M01-19;
    // until then a view that fails leaves the page empty and the error in the console.
    disableGlobalCatchBoundary: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
