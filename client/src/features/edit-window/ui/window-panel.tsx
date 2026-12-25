import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import type { Programme } from '@/entities/programme';
import {
  dayName,
  holds,
  planRepeat,
  planWindow,
  shortDayName,
  WEEKDAY_NAMES,
} from '@/entities/rule';
import type { Clash, DayChange, DayId, DayRules, RuleWindow } from '@/entities/rule';
import { getErrorMessage } from '@/shared/api';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import type { DraftControl } from '@/shared/lib/draft';
import { formatSpan, formatTimeOfDay, gapsOf, MINUTES_IN_DAY } from '@/shared/lib/time';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  ConflictNotice,
  Dialog,
  Notice,
  TimeField,
} from '@/shared/ui';

import { useSaveDays } from '../model/use-save-days';
import type { SaveReport } from '../model/use-save-days';
import { formOfWindow, lengthOf, windowOf } from '../model/window-form';
import type { WindowForm } from '../model/window-form';

import { ProgrammeShares } from './programme-shares';

import styles from './window-panel.module.css';

/** The window a panel was opened on. */
export interface WindowTarget {
  /** The day it was opened on. */
  readonly day: DayId;
  /** Absent for a new window. */
  readonly original: RuleWindow | null;
  /** Start of a new window. */
  readonly start: number;
  /** Days a new window applies to at first. */
  readonly days: readonly DayId[];
}

export interface WindowPanelProps {
  readonly channelId: number;
  /** The weekdays of the channel, or the one special date being edited. */
  readonly days: readonly DayRules[];
  readonly target: WindowTarget;
  readonly programmes: readonly Programme[];
  readonly onClose: () => void;
  /** These days were saved; what is already built from them does not follow. */
  readonly onSaved: (days: readonly DayId[]) => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

const namesOf = (days: readonly DayId[]): string => days.map((day) => shortDayName(day)).join(', ');

function reportText({ saved, failed }: SaveReport): string {
  const done = saved.length === 0 ? '' : `Saved for ${namesOf(saved)}. `;
  const reasons = [...new Set(failed.map(({ error }) => getErrorMessage(error)))].join('. ');
  return `${done}Not saved for ${namesOf(failed.map(({ day }) => day))}: ${reasons}. Try again for those.`;
}

const clashText = ({ day, window }: Clash): string =>
  `Overlaps ${formatSpan(window)} on ${shortDayName(day)}.`;

function DayChoice({
  days,
  chosen,
  opened,
  onChange,
}: {
  readonly days: readonly DayRules[];
  readonly chosen: readonly DayId[];
  readonly opened: DayId;
  readonly onChange: (chosen: readonly DayId[]) => void;
}): ReactNode {
  const all = days.map(({ day }) => day);
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Days</legend>
      <div className={styles.days}>
        {all.map((day) => (
          <Checkbox
            key={day}
            label={WEEKDAY_NAMES[Number(day)]?.slice(0, 3)}
            checked={chosen.includes(day)}
            onCheckedChange={(checked) => {
              onChange(all.filter((other) => (other === day ? checked : chosen.includes(other))));
            }}
          />
        ))}
      </div>
      <div className={styles.quick}>
        <Button
          size="sm"
          onClick={() => {
            onChange(all);
          }}
        >
          Every day
        </Button>
        <Button
          size="sm"
          onClick={() => {
            onChange([opened]);
          }}
        >
          Only {dayName(opened)}
        </Button>
      </div>
      <p className={styles.hint}>
        The change applies to the ticked days. The others stay as they are.
      </p>
    </fieldset>
  );
}

/** Minutes free from `start` on the first chosen day, ignoring the window being edited. */
function roomAt(
  days: readonly DayRules[],
  original: RuleWindow | null,
  values: WindowForm,
): number | null {
  const rules = days.find(({ day }) => values.days.includes(day));
  if (rules === undefined) {
    return null;
  }
  const others = rules.windows.filter((window) => window.start !== original?.start);
  const gap = gapsOf(others).find(({ start, end }) => start <= values.start && values.start < end);
  return (gap?.end ?? values.start) - values.start;
}

const sameContent = (a: WindowForm, b: WindowForm): boolean =>
  JSON.stringify([a.start, a.options]) === JSON.stringify([b.start, b.options]);

/** Saves days, closes when all are saved, and keeps the edits and the report otherwise. */
function useRunChanges(
  { channelId, onClose, onSaved }: WindowPanelProps,
  draft: DraftControl<WindowForm>,
  server: WindowForm,
) {
  const save = useSaveDays(channelId);
  const [report, setReport] = useState<SaveReport | null>(null);
  /** `narrow` ticks only the refused days, for an action that must not run twice on the others. */
  const run = (changes: readonly DayChange[], narrow = false): void => {
    setReport(null);
    save.mutate(changes, {
      onSuccess: (result) => {
        if (result.saved.length > 0) {
          onSaved(result.saved);
        }
        if (result.failed.length === 0) {
          draft.discard();
          onClose();
          return;
        }
        if (narrow) {
          draft.change((values) => ({ ...values, days: result.failed.map(({ day }) => day) }));
        }
        draft.moveTo(server, draft.version + result.saved.length);
        setReport(result);
      },
    });
  };
  return { run, report, saving: save.isPending };
}

/** The days that have the window now; a new one starts on the days it was opened for. */
const holdingDays = (days: readonly DayRules[], { original, days: chosen }: WindowTarget) =>
  original === null ? chosen : days.filter((rules) => holds(rules, original)).map(({ day }) => day);

const draftKey = (channelId: number, { day, original, start }: WindowTarget): string =>
  `draft:window:${String(channelId)}:${String(day)}:${original === null ? `new-${String(start)}` : String(original.start)}`;

/** What the form would change, and whether it may be saved. */
function assess(
  { days, target, programmes }: WindowPanelProps,
  values: WindowForm,
  conflict: boolean,
  saving: boolean,
) {
  const length = lengthOf(values.options, programmes);
  const next = windowOf(values, length);
  const plan = planWindow(days, values.days, target.original, next);
  // No length yet: nothing can end too late.
  const pastMidnight = values.start + (length ?? 0) > MINUTES_IN_DAY;
  const valid = next !== null && !pastMidnight && plan.clashes.length === 0;
  const savable = valid && plan.changes.length > 0 && !conflict && !saving;
  // Nothing to change although the window is complete: it is there already.
  const repeated = valid && plan.changes.length === 0;
  return { length, plan, pastMidnight, conflict, savable, repeated };
}

function useWindowForm(props: WindowPanelProps) {
  const { channelId, days, target, onUnsaved } = props;
  const server = formOfWindow(target.original, target.start, holdingDays(days, target));
  // Every save raises one version, so the sum tells whether anything changed since the edits began.
  const revision = days.reduce((sum, { version }) => sum + version, 0);
  const draft = useDraft(draftKey(channelId, target), server, revision);
  const { run, report, saving } = useRunChanges(props, draft, server);
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);

  const { values } = draft;
  const verdict = assess(props, values, revision > draft.version && draft.dirty, saving);
  const { plan, savable } = verdict;
  const submit = (): void => {
    if (savable) {
      run(plan.changes);
    }
  };
  useSaveKey(submit);
  return { ...verdict, draft, server, revision, values, saving, report, run, submit };
}

function FillAfter({
  days,
  chosen,
  original,
  dirty,
  onRun,
}: {
  readonly days: readonly DayRules[];
  readonly chosen: readonly DayId[];
  readonly original: RuleWindow;
  readonly dirty: boolean;
  readonly onRun: (changes: readonly DayChange[]) => void;
}): ReactNode {
  const once = planRepeat(days, chosen, original, 1);
  const rest = planRepeat(days, chosen, original, Number.POSITIVE_INFINITY);
  const hint = (): string => {
    if (dirty) {
      return 'Save or discard your changes first.';
    }
    return once.length === 0
      ? 'There is no room for it right after this window.'
      : 'Adds the same window back to back on the ticked days.';
  };
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Fill the time after it</legend>
      <div className={styles.quick}>
        <Button
          size="sm"
          disabled={dirty || once.length === 0}
          onClick={() => {
            onRun(once);
          }}
        >
          Add once more
        </Button>
        <Button
          size="sm"
          disabled={dirty || rest.length === 0}
          onClick={() => {
            onRun(rest);
          }}
        >
          Repeat until the next window
        </Button>
      </div>
      <p className={styles.hint}>{hint()}</p>
    </fieldset>
  );
}

function Problems({
  clashes,
  pastMidnight,
  noDays,
  repeated,
}: {
  readonly clashes: readonly Clash[];
  readonly pastMidnight: boolean;
  readonly noDays: boolean;
  /** A new window that the ticked days have already. */
  readonly repeated: boolean;
}): ReactNode {
  const found = [
    ...(pastMidnight ? ['It would end after 24:00. Start it earlier.'] : []),
    ...(noDays ? ['Tick at least one day.'] : []),
    ...(repeated && !noDays ? ['Every ticked day already has this window.'] : []),
    ...clashes.map(clashText),
  ];
  return found.length === 0 ? null : <Notice tone="danger">{found.join(' ')}</Notice>;
}

type Question = 'discard' | 'delete';
type FormState = ReturnType<typeof useWindowForm>;

function Messages({
  form,
  onClose,
}: {
  readonly form: FormState;
  readonly onClose: () => void;
}): ReactNode {
  const { draft, conflict, report } = form;
  if (conflict) {
    return (
      <ConflictNotice
        onReload={() => {
          draft.discard();
          onClose();
        }}
        onKeep={() => {
          draft.moveTo(form.server, form.revision);
        }}
      />
    );
  }
  return report === null ? null : <Notice tone="danger">{reportText(report)}</Notice>;
}

function Times({ form }: { readonly form: FormState }): ReactNode {
  const { draft, values, length, pastMidnight } = form;
  return (
    <div className={styles.times}>
      <TimeField
        label="Starts, UTC"
        value={values.start}
        onValueChange={(start) => {
          draft.change((current) => ({
            ...current,
            start: Math.min(start, MINUTES_IN_DAY - 1),
          }));
        }}
      />
      <p className={styles.end}>
        <span className={styles.hint}>Ends</span>
        <output className={styles.endTime}>
          {length === null || pastMidnight ? '--:--' : formatTimeOfDay(values.start + length)}
        </output>
      </p>
    </div>
  );
}

function PanelKeys({
  form,
  formId,
  isNew,
  onDelete,
  onCancel,
}: {
  readonly form: FormState;
  readonly formId: string;
  readonly isNew: boolean;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  return (
    <>
      {!isNew && (
        <span className={styles.delete}>
          <Button
            variant="danger"
            disabled={form.saving || form.values.days.length === 0}
            onClick={onDelete}
          >
            Delete
          </Button>
        </span>
      )}
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="primary" type="submit" form={formId} disabled={!form.savable}>
        {form.saving ? 'Saving' : 'Save'}
      </Button>
    </>
  );
}

function Confirm({
  asking,
  days,
  onAnswer,
  onClose,
}: {
  readonly asking: Question | null;
  readonly days: readonly DayId[];
  readonly onAnswer: (confirmed: Question) => void;
  readonly onClose: () => void;
}): ReactNode {
  const deleting = asking === 'delete';
  return (
    <ConfirmDialog
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={deleting ? 'Delete the window?' : 'Discard your changes?'}
      description={
        deleting
          ? `Deleted on ${namesOf(days)}. That time stays uncovered until another window fills it.`
          : 'Your unsaved changes will be lost.'
      }
      confirmLabel={deleting ? 'Delete' : 'Discard'}
      danger
      onConfirm={() => {
        onClose();
        onAnswer(asking ?? 'discard');
      }}
    />
  );
}

/** The side panel of one window: its days, start, and programmes. */
export function WindowPanel(props: WindowPanelProps): ReactNode {
  const { days, target, programmes, onClose } = props;
  const { original, day } = target;
  const form = useWindowForm(props);
  const { draft, values } = form;
  const [asking, setAsking] = useState<Question | null>(null);
  const formId = useId();
  const weekly = typeof day === 'number';
  const change = (next: Partial<WindowForm>): void => {
    draft.change((current) => ({ ...current, ...next }));
  };
  const close = (): void => {
    if (draft.dirty) {
      setAsking('discard');
    } else {
      onClose();
    }
  };
  const answer = (confirmed: Question): void => {
    if (confirmed === 'delete') {
      form.run(planWindow(days, values.days, original, null).changes);
    } else {
      draft.discard();
      onClose();
    }
  };
  return (
    <Dialog
      side
      open
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
      title={original === null ? 'New window' : `Window ${formatSpan(original)}`}
      description={weekly ? undefined : dayName(day)}
      actions={
        <PanelKeys
          form={form}
          formId={formId}
          isNew={original === null}
          onDelete={() => {
            setAsking('delete');
          }}
          onCancel={close}
        />
      }
    >
      <form
        id={formId}
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <Messages form={form} onClose={onClose} />
        {weekly && (
          <DayChoice
            days={days}
            chosen={values.days}
            opened={day}
            onChange={(chosen) => {
              change({ days: chosen });
            }}
          />
        )}
        <Times form={form} />
        <ProgrammeShares
          options={values.options}
          programmes={programmes}
          room={roomAt(days, original, values)}
          onChange={(options) => {
            change({ options });
          }}
        />
        <Problems
          clashes={form.plan.clashes}
          pastMidnight={form.pastMidnight}
          noDays={values.days.length === 0}
          repeated={original === null && form.repeated}
        />
        {original !== null && (
          <FillAfter
            days={days}
            chosen={values.days}
            original={original}
            // The ticked days only choose where to add; other edits have to be saved first.
            dirty={!sameContent(values, form.server)}
            onRun={(changes) => {
              form.run(changes, true);
            }}
          />
        )}
      </form>
      <Confirm
        asking={asking}
        days={values.days}
        onAnswer={answer}
        onClose={() => {
          setAsking(null);
        }}
      />
    </Dialog>
  );
}
