import type { ReactNode } from 'react';

import { CenteredScreen } from '@/shared/ui';

/** Shown to a signed-in account without access. */
export function NoAccessPage(): ReactNode {
  return (
    <CenteredScreen>
      <h1>No access</h1>
      <p>Your account is not an editor of this station. Ask an administrator for the role.</p>
    </CenteredScreen>
  );
}
