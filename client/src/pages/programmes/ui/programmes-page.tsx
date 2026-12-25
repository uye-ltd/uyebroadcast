import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { CreateProgrammeButton } from '@/features/create-programme';
import { Page } from '@/shared/ui';
import { ProgrammeList } from '@/widgets/programme-list';

/** All programmes of the station. */
export function ProgrammesPage(): ReactNode {
  const navigate = useNavigate();
  return (
    <Page
      title="Programmes"
      actions={
        <CreateProgrammeButton
          onCreated={(programmeId) => {
            void navigate({ to: '/programmes/$programmeId', params: { programmeId } });
          }}
        />
      }
    >
      <ProgrammeList
        renderLink={(programme) => (
          <Link to="/programmes/$programmeId" params={{ programmeId: programme.id }}>
            {programme.title}
          </Link>
        )}
      />
    </Page>
  );
}
