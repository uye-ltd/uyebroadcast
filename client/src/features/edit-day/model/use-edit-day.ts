import { useMutation, useQueryClient } from '@tanstack/react-query';

import { dayKeys, useDayRepository } from '@/entities/day';
import type { DateSchedule, Day, DayRef } from '@/entities/day';

import { applyEdit } from './edits';
import type { DayEdit } from './edits';

/** A change that was made, with the day before and after it. */
export interface EditDone {
  readonly edit: DayEdit;
  readonly before: Day;
  readonly after: Day;
}

/** Writes what a request answers into the date, over any older answer that is still under way. */
function useStoreDay() {
  const client = useQueryClient();
  return {
    stop: (date: string) => client.cancelQueries({ queryKey: dayKeys.date(date) }),
    store: async (day: Day) => {
      const key = dayKeys.date(day.date);
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<DateSchedule>(key, (schedule) =>
        schedule === undefined
          ? undefined
          : {
              ...schedule,
              channels: schedule.channels.map((item) =>
                item.channel.id === day.channelId ? { ...item, day } : item,
              ),
            },
      );
    },
    reload: (date: string) => client.invalidateQueries({ queryKey: dayKeys.date(date) }),
  };
}

/** Changes a day; every change is a new version, which the radio gets at once if it is ready. */
export function useEditDay() {
  const repository = useDayRepository();
  const { stop, store, reload } = useStoreDay();
  return useMutation({
    mutationKey: ['edit-day'],
    // The edit starts from the day on the screen, not from one that arrives meanwhile.
    onMutate: ({ day }: { readonly day: Day; readonly edit: DayEdit }) => stop(day.date),
    mutationFn: async ({ day, edit }): Promise<EditDone> => {
      const after = await applyEdit(repository, day, day.version, edit);
      await store(after);
      return { edit, before: day, after };
    },
    // Whatever was refused, the day on the screen may be old.
    onError: (_error, { day }) => reload(day.date),
  });
}

/** Builds a day that does not exist yet by the rules. */
export function useBuildDay() {
  const repository = useDayRepository();
  const { store, reload } = useStoreDay();
  return useMutation({
    mutationKey: ['build-day'],
    mutationFn: async (ref: DayRef) => {
      await store(await repository.build(ref));
    },
    onError: (_error, { date }) => reload(date),
  });
}

/** Gives the radio the current version of every ready day again. */
export function useSendDays() {
  const repository = useDayRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['send-days'],
    mutationFn: () => repository.send(),
    onSettled: () => client.invalidateQueries({ queryKey: dayKeys.all }),
  });
}
