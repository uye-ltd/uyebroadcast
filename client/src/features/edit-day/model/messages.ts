import { getErrorMessage, getProblemCode } from '@/shared/api';

const MESSAGES: Partial<Record<string, string>> = {
  stale_version:
    'Someone else changed this day a moment ago, so nothing was saved. The day is up to date now and your input is still here: check it and try again.',
  airing_locked: 'Too late: this time has begun or begins within a minute.',
  airings_overlap: 'Other airings take this time now. Check the day and try again.',
  airing_not_found: 'This airing is no longer in the day.',
  day_read_only: 'This day is over and can no longer be changed.',
  episode_is_draft: 'The episode is a draft. Make it ready on its page, or choose another one.',
  episode_deleted: 'The episode was deleted. The airing keeps its copy and still goes on air.',
  episode_not_found: 'The episode was deleted. Choose another one.',
  programme_archived: 'The programme is archived. Choose another one.',
  channel_archived: 'The channel is archived, so its days cannot be changed.',
  catalogue_unavailable:
    'The catalogue is unavailable, so new tracks cannot be saved yet. Your tracks are kept here; try again later.',
  unknown_tracks: 'The catalogue no longer has some of the new tracks. Remove them and save again.',
  day_exists: 'Someone else has just built this day.',
};

/** Why a change of a day failed and what to do about it. */
export const dayErrorMessage = (error: unknown): string =>
  MESSAGES[getProblemCode(error) ?? ''] ?? getErrorMessage(error);
