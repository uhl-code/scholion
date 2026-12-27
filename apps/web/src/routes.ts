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

const GALLERY = '/dev/gallery';

interface RouterOptions {
  /** The browser's own, except in tests. */
  readonly history?: RouterHistory | undefined;
  /** Loads the gallery of the components, where the build has it. */
  readonly loadGallery?: (() => Promise<{ readonly Gallery: () => ReactNode }>) | undefined;
}

export function createAppRouter({ history, loadGallery }: RouterOptions = {}) {
  const gallery =
    loadGallery === undefined
      ? []
      : [
          // Not the router's `lazyRouteComponent`, which reloads the page by itself when a script is
          // missing (docs/tech/platforms-release.md#web-app-pwa).
          createRoute({ getParentRoute: () => root, path: GALLERY }).lazy(async () => {
            const { Gallery } = await loadGallery();
            return createLazyRoute(GALLERY)({ component: Gallery });
          }),
        ];
  return createRouter({
    routeTree: root.addChildren([...views, ...gallery]),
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
