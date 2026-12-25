import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '@tanstack/react-router';
import type { RouterHistory } from '@tanstack/react-router';

import { NotFoundPage } from '@/pages/not-found';
import { SchedulePage } from '@/pages/schedule';
import { APP_NAME } from '@/shared/config';
import { isDate } from '@/shared/lib/time';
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
  validateSearch: (
    search: Record<string, unknown>,
  ): { date?: string; channel?: number; airing?: string } => ({
    ...(typeof search['date'] === 'string' && isDate(search['date'])
      ? { date: search['date'] }
      : {}),
    ...(typeof search['channel'] === 'number' ? { channel: search['channel'] } : {}),
    ...(typeof search['airing'] === 'string' ? { airing: search['airing'] } : {}),
  }),
  component: function Route() {
    const navigate = scheduleRoute.useNavigate();
    return (
      <SchedulePage
        selection={scheduleRoute.useSearch()}
        onSelect={({ date, channel, airing }) => {
          void navigate({
            search: {
              ...(date === undefined ? {} : { date }),
              ...(channel === undefined ? {} : { channel }),
              ...(airing === undefined ? {} : { airing }),
            },
          });
        }}
      />
    );
  },
});

const programmesRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/programmes',
  head: title('Programmes'),
  component: lazyRouteComponent(() => import('@/pages/programmes'), 'ProgrammesPage'),
});

const programmeRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/programmes/$programmeId',
  head: title('Programme'),
  component: lazyRouteComponent(async () => {
    const { ProgrammePage } = await import('@/pages/programme');
    return {
      Route: () => <ProgrammePage programmeId={programmeRoute.useParams().programmeId} />,
    };
  }, 'Route'),
});

const episodeRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/programmes/$programmeId/episodes/$episodeId',
  head: title('Episode'),
  component: lazyRouteComponent(async () => {
    const { EpisodePage } = await import('@/pages/episode');
    return { Route: () => <EpisodePage episodeId={episodeRoute.useParams().episodeId} /> };
  }, 'Route'),
});

const rulesRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/rules',
  head: title('Rules'),
  validateSearch: (
    search: Record<string, unknown>,
  ): { channel?: number; view?: 'dates'; date?: string } => ({
    ...(typeof search['channel'] === 'number' ? { channel: search['channel'] } : {}),
    ...(search['view'] === 'dates' ? { view: 'dates' as const } : {}),
    ...(typeof search['date'] === 'string' ? { date: search['date'] } : {}),
  }),
  component: lazyRouteComponent(async () => {
    const { RulesPage } = await import('@/pages/rules');
    return {
      Route: () => {
        const navigate = rulesRoute.useNavigate();
        return (
          <RulesPage
            selection={rulesRoute.useSearch()}
            onSelect={({ channel, view, date }) => {
              void navigate({
                search: {
                  ...(channel === undefined ? {} : { channel }),
                  ...(view === undefined ? {} : { view }),
                  ...(date === undefined ? {} : { date }),
                },
                replace: true,
              });
            }}
          />
        );
      },
    };
  }, 'Route'),
});

const channelsRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/channels',
  head: title('Channels'),
  component: lazyRouteComponent(() => import('@/pages/channels'), 'ChannelsPage'),
});

const archiveRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/archive',
  head: title('Archive'),
  component: lazyRouteComponent(() => import('@/pages/archive'), 'ArchivePage'),
});

const logRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '/log',
  head: title('Log'),
  validateSearch: (
    search: Record<string, unknown>,
  ): { channel?: number; since?: string; until?: string; track?: string } => ({
    ...(typeof search['channel'] === 'number' ? { channel: search['channel'] } : {}),
    ...(typeof search['since'] === 'string' && isDate(search['since'])
      ? { since: search['since'] }
      : {}),
    ...(typeof search['until'] === 'string' && isDate(search['until'])
      ? { until: search['until'] }
      : {}),
    ...(typeof search['track'] === 'string' ? { track: search['track'] } : {}),
  }),
  component: lazyRouteComponent(async () => {
    const { LogPage } = await import('@/pages/log');
    return {
      Route: () => {
        const navigate = logRoute.useNavigate();
        const { channel, since, until, track } = logRoute.useSearch();
        return (
          <LogPage
            filters={{ channelId: channel, since, until, trackKey: track }}
            onFilters={(next) => {
              void navigate({
                search: {
                  ...(next.channelId === undefined ? {} : { channel: next.channelId }),
                  ...(next.since === undefined ? {} : { since: next.since }),
                  ...(next.until === undefined ? {} : { until: next.until }),
                  ...(next.trackKey === undefined ? {} : { track: next.trackKey }),
                },
                replace: true,
              });
            }}
          />
        );
      },
    };
  }, 'Route'),
});

// Component samples; the condition also keeps their chunk out of production builds.
const kitRoutes = import.meta.env.DEV
  ? [
      createRoute({
        getParentRoute: () => editorRoute,
        path: '/_kit',
        head: title('Components'),
        component: lazyRouteComponent(() => import('@/pages/kit'), 'KitPage'),
      }),
    ]
  : [];

const notFoundRoute = createRoute({
  getParentRoute: () => editorRoute,
  path: '$',
  head: title('Page not found'),
  component: NotFoundPage,
});

const routeTree = rootRoute.addChildren([
  editorRoute.addChildren([
    scheduleRoute,
    programmesRoute,
    programmeRoute,
    episodeRoute,
    rulesRoute,
    channelsRoute,
    archiveRoute,
    logRoute,
    notFoundRoute,
    ...kitRoutes,
  ]),
]);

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
