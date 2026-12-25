import { createRequiredContext } from '@/shared/lib/react';

/** Port that turns a track key into the address of its audio. */
export type AudioSource = (trackKey: string) => string;

const { Provider, useValue } = createRequiredContext<AudioSource>('AudioSourceContext');

export const AudioSourceProvider = Provider;
export const useAudioSource = useValue;

/** Audio served by `/api/v1/audio`; `baseUrl` is the origin of the API. */
export const createHttpAudioSource =
  (baseUrl: string): AudioSource =>
  (trackKey) =>
    `${baseUrl}/api/v1/audio/${encodeURIComponent(trackKey)}`;
