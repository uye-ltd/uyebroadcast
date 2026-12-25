import type { ReactNode } from 'react';

import { getErrorMessage } from '@/shared/api';
import { Button, Notice } from '@/shared/ui';

import { useCreateEpisode } from '../model/use-create-episode';

/** Key that adds an episode to a programme. */
export function CreateEpisodeButton({
  programmeId,
  onCreated,
}: {
  readonly programmeId: string;
  readonly onCreated: (episodeId: string) => void;
}): ReactNode {
  const create = useCreateEpisode(programmeId, onCreated);
  return (
    <>
      {create.isError && <Notice tone="danger">{getErrorMessage(create.error)}</Notice>}
      <Button
        disabled={create.isPending}
        onClick={() => {
          create.mutate();
        }}
      >
        New episode
      </Button>
    </>
  );
}
