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
  // Nothing reads the ID yet, so nothing checks it: that comes with the first project (M01-19).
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

/** @param history The browser's own, except in tests. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree: routes,
    ...(history === undefined ? {} : { history }),
    // An address below a known one is no less unknown, and gets the same view.
    notFoundMode: 'root',
    // The router's own error page is English and unstyled; an error stays visible as what it is.
    disableGlobalCatchBoundary: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
