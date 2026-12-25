import { z } from 'zod';

/** What the dialog asks for; the rest is filled in on the programme page. */
export const newProgrammeSchema = z.object({
  title: z.string().trim().min(1, 'Give the programme a title.').max(200),
  durationMinutes: z.number('Give a length in minutes.').int().min(1).max(1440),
});
