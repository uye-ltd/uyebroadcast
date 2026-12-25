import type { ReactNode } from 'react';

import { Badge } from '@/shared/ui';

import type { EpisodeStatus } from '../model/episode';

/** Whether an episode may go on air. */
export function EpisodeStatusBadge({ status }: { readonly status: EpisodeStatus }): ReactNode {
  return status === 'ready' ? <Badge tone="ok">Ready</Badge> : <Badge>Draft</Badge>;
}
