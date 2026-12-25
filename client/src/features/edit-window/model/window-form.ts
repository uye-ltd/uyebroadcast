import type { Programme } from '@/entities/programme';
import type { DayId, PickMode, RuleWindow } from '@/entities/rule';

export interface OptionForm {
  readonly programmeId: string;
  readonly weight: number | null;
  readonly pick: PickMode;
  readonly restDays: number | null;
}

/** What the panel of a window holds. */
export interface WindowForm {
  readonly start: number;
  readonly options: readonly OptionForm[];
  /** The days the change applies to. */
  readonly days: readonly DayId[];
}

const TOTAL = 100;

export const totalWeight = (options: readonly OptionForm[]): number =>
  options.reduce((sum, option) => sum + (option.weight ?? 0), 0);

/** Equal shares of 100; the first ones take the remainder. */
function evenShares(count: number): number[] {
  return Array.from(
    { length: count },
    (_, index) => Math.floor(TOTAL / count) + (index < TOTAL % count ? 1 : 0),
  );
}

const isEven = (options: readonly OptionForm[]): boolean => {
  const even = evenShares(options.length);
  return options.every((option, index) => option.weight === even[index]);
};

const shareEvenly = (options: readonly OptionForm[]): readonly OptionForm[] => {
  const even = evenShares(options.length);
  return options.map((option, index) => ({ ...option, weight: even[index] ?? null }));
};

/** Adds a programme. Even shares stay even; chosen shares are kept and the new one takes the rest. */
export function addOption(
  options: readonly OptionForm[],
  programmeId: string,
): readonly OptionForm[] {
  const rest = TOTAL - totalWeight(options);
  const added: OptionForm = {
    programmeId,
    weight: rest > 0 ? rest : null,
    pick: 'random',
    restDays: 0,
  };
  const next = [...options, added];
  return isEven(options) ? shareEvenly(next) : next;
}

export function removeOption(
  options: readonly OptionForm[],
  programmeId: string,
): readonly OptionForm[] {
  const next = options.filter((option) => option.programmeId !== programmeId);
  return isEven(options) ? shareEvenly(next) : next;
}

/** How far the shares are from 100, in words. */
export function sharesState(options: readonly OptionForm[]): string {
  const total = totalWeight(options);
  if (total === TOTAL) {
    return 'Shares add up to 100%.';
  }
  return total < TOTAL
    ? `Shares add up to ${String(total)}%: ${String(TOTAL - total)}% missing.`
    : `Shares add up to ${String(total)}%: ${String(total - TOTAL)}% too many.`;
}

/** Minutes of a window: the length of its programmes, or `null` while it has none. */
export const lengthOf = (
  options: readonly OptionForm[],
  programmes: readonly Programme[],
): number | null =>
  programmes.find((programme) => programme.id === options[0]?.programmeId)?.durationMinutes ?? null;

export const formOfWindow = (
  window: RuleWindow | null,
  start: number,
  days: readonly DayId[],
): WindowForm => ({
  start: window?.start ?? start,
  options: window?.options ?? [],
  days,
});

/** The window the form describes, or `null` while it is incomplete. */
export function windowOf(form: WindowForm, length: number | null): RuleWindow | null {
  const complete =
    length !== null &&
    totalWeight(form.options) === TOTAL &&
    form.options.every((option) => option.weight !== null && option.weight > 0);
  return complete
    ? {
        start: form.start,
        end: form.start + length,
        options: form.options.map(({ programmeId, weight, pick, restDays }) => ({
          programmeId,
          weight: weight ?? 0,
          pick,
          restDays: restDays ?? 0,
        })),
      }
    : null;
}
