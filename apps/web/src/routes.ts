// The addresses inside the app. The host serves its page for each of them
// (docs/tech/platforms-release.md#web-app-pwa): a new kind of address also needs its rules in
// public/_redirects and public/_headers, which config/deployment.test.ts checks.
import {
  createLazyRoute,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { MissingProject, UnknownAddress } from './shell/dead-ends.tsx';
import { FirstRun } from './shell/first-run.tsx';

const root = createRootRoute({ notFoundComponent: UnknownAddress });

const views = [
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
];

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

type LoadPage = () => Promise<() => ReactNode>;

/** What helps whoever checks the app, below /dev/ (docs/tech/platforms-release.md#test-aids). */
export interface DevPages {
  /** The components. */
  readonly gallery: LoadPage;
  /** The storage on this device. */
  readonly storage: LoadPage;
}

// Not the router's `lazyRouteComponent`, which reloads the page by itself when a script is missing
// (docs/tech/platforms-release.md#web-app-pwa).
const devPage = (path: '/dev/gallery' | '/dev/storage', load: LoadPage) =>
  createRoute({ getParentRoute: () => root, path }).lazy(async () =>
    createLazyRoute(path)({ component: await load() }),
  );

interface RouterOptions {
  /** The browser's own, except in tests. */
  readonly history?: RouterHistory | undefined;
  /** Where the build has them. */
  readonly devPages?: DevPages | undefined;
}

export function createAppRouter({ history, devPages }: RouterOptions = {}) {
  const pages =
    devPages === undefined
      ? []
      : [devPage('/dev/gallery', devPages.gallery), devPage('/dev/storage', devPages.storage)];
  return createRouter({
    routeTree: root.addChildren([...views, ...pages]),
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
