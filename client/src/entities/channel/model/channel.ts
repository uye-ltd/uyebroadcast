export type ChannelColor = 'blue' | 'red';

/** The editable fields of a channel. */
export interface ChannelData {
  readonly title: string;
  /** Empty: derived from the title when the channel is created, kept when it is changed. */
  readonly slug: string;
  readonly color: ChannelColor;
  readonly crossfadeSeconds: number;
  readonly tags: readonly string[];
  readonly sortOrder: number;
}

/** One stream of the radio. */
export interface Channel extends ChannelData {
  readonly id: number;
  readonly version: number;
  readonly archived: boolean;
}

/**
 * Whether saving `next` restarts the radio stream: a new channel, a new slug, or crossfade switched
 * on or off. Archiving and restoring restart it too.
 */
export function restartsStream(current: ChannelData | null, next: ChannelData): boolean {
  if (current === null) {
    return true;
  }
  const renamed = next.slug !== '' && next.slug !== current.slug;
  return renamed || current.crossfadeSeconds > 0 !== next.crossfadeSeconds > 0;
}
