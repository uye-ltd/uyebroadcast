import { z } from 'zod';

import type { ChannelData } from '@/entities/channel';

/** What the form of a channel holds. */
export interface ChannelForm {
  readonly title: string;
  readonly slug: string;
  readonly color: ChannelData['color'];
  readonly crossfadeSeconds: number | null;
  /** Comma separated. */
  readonly tags: string;
  readonly sortOrder: number;
}

export const formOf = (data: ChannelData): ChannelForm => ({
  title: data.title,
  slug: data.slug,
  color: data.color,
  crossfadeSeconds: data.crossfadeSeconds,
  tags: data.tags.join(', '),
  sortOrder: data.sortOrder,
});

export const channelFormSchema = z.object({
  title: z.string().trim().min(1, 'Give the channel a title.').max(200),
  slug: z
    .string()
    .max(64, 'At most 64 characters.')
    .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, 'Small Latin letters and digits, joined by dashes.'),
  color: z.enum(['blue', 'red']),
  crossfadeSeconds: z.number('Give the seconds; 0 is off.').int().min(0).max(30),
  tags: z
    .string()
    .transform((text) =>
      text
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag !== ''),
    )
    .pipe(z.array(z.string().max(100, 'A tag has at most 100 characters.')).max(100)),
  sortOrder: z.number(),
});
