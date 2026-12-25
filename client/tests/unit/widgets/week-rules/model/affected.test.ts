import { describe, expect, it } from 'vitest';

import type { ChannelRules } from '@/entities/rule';
import { affectedDates } from '@/widgets/week-rules/model/affected';

const special = { day: '2026-12-26', version: 1, windows: [], gaps: [], warnings: [] };
const rules: ChannelRules = { weekdays: [], dates: [special] };
const built = ['2026-12-25', '2026-12-26', '2026-12-28'].flatMap((date) => [
  { channelId: 1, date, ready: true },
  { channelId: 2, date, ready: true },
]);

describe('affectedDates', () => {
  it('finds the built dates of the changed weekdays on the channel', () => {
    expect(affectedDates(built, 1, [0, 4], rules)).toEqual(['2026-12-25', '2026-12-28']);
  });

  it('leaves out a weekday that a special date replaces', () => {
    expect(affectedDates(built, 1, [5], rules)).toEqual([]);
    expect(affectedDates(built, 1, ['2026-12-26'], rules)).toEqual(['2026-12-26']);
  });
});
