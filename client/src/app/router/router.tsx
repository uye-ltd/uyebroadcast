import { createRootRouteWithContext, createRoute, createRouter } from '@tanstack/react-router';
import type { RouterHistory } from '@tanstack/react-router';

import { NotFoundPage } from '@/pages/not-found';
import { SchedulePage } from '@/pages/schedule';
import { APP_NAME } from '@/shared/config';
import { Spinner } from '@/shared/ui';

import type { AppDependencies } from '../composition/dependencies';
import { EditorGate } from '../layouts/editor-gate';
import { RootLayout } from '../layouts/root-layout';
import { RouteError } from '../layouts/route-error';

/** `head` option that sets the document title; the deepest matched route wins. */
const title = (page?: string) => () => ({
  meta: [{ title: page === undefined ? APP_NAME : `${page} · ${APP_NAME}` }],
});

/** Values available to route loaders and `beforeLoad`: the application dependencies. */
export type RouterContext = AppDependencies;

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  errorComponent: RouteError,
  // Shown for `notFound()` thrown by loaders; unknown URLs match `notFoundRoute` below.
  notFoundComponent: NotFoundPage,
  head: title(),
});

// Pathless: every page below it is for editors only.
const editorRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'editor',
  component: EditorGate,
});

const scheduleRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/',
  head: title('Schedule'),
  component: SchedulePage,
});

const notFoundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '$',
  head: title('Page not found'),
  component: NotFoundPage,
});

const routeTree = rootRoute.addChildren([editorRoute.addChildren([scheduleRoute]), notFoundRoute]);

/** Creates the application router; tests pass a memory history. */
export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    defaultPreload: 'intent',
    defaultPendingComponent: () => <Spinner label="Loading page" />,
    scrollRestoration: true,
    ...(history === undefined ? {} : { history }),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
