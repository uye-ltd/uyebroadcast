import { useQuery } from '@tanstack/react-query';
import { Outlet, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { sessionQueries, useSessionRepository } from '@/entities/session';
import { NoAccessPage } from '@/pages/no-access';
import { SignInRequiredPage } from '@/pages/sign-in-required';
import { getErrorMessage } from '@/shared/api';
import { ErrorState, Spinner } from '@/shared/ui';

/** Renders the matched page for an editor, and otherwise says why it cannot. */
export function EditorGate(): ReactNode {
  const session = useQuery(sessionQueries.me(useSessionRepository()));
  const href = useRouterState({ select: (state) => state.location.href });

  if (session.data === undefined) {
    return session.isError ? (
      <ErrorState
        title="Could not check your session"
        message={getErrorMessage(session.error)}
        onRetry={() => {
          void session.refetch();
        }}
      />
    ) : (
      <Spinner label="Checking your session" />
    );
  }
  switch (session.data.status) {
    case 'anonymous':
      return <SignInRequiredPage next={href} />;
    case 'forbidden':
      return <NoAccessPage />;
    case 'editor':
      return <Outlet />;
  }
}
