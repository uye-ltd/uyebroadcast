import type { ReactNode } from 'react';

import { useSignOut } from '@/features/sign-out';
import { getErrorMessage } from '@/shared/api';
import { Button, Icon, Menu, useToast } from '@/shared/ui';

/** Name of the editor, with a menu to sign out. */
export function UserMenu({ username }: { readonly username: string }): ReactNode {
  const signOut = useSignOut();
  const showToast = useToast();
  return (
    <Menu
      side="top"
      trigger={
        <Button variant="quiet" size="sm" disabled={signOut.isPending}>
          {username}
          <Icon name="chevron-down" />
        </Button>
      }
      actions={[
        {
          label: 'Sign out',
          onSelect: () => {
            signOut.mutate(undefined, {
              onError: (error) => {
                showToast({
                  title: 'Could not sign out',
                  description: getErrorMessage(error),
                  danger: true,
                });
              },
            });
          },
        },
      ]}
    />
  );
}
