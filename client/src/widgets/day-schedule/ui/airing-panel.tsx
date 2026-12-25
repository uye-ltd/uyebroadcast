import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { dayQueries, episodeName, phaseOf, useDayRepository } from '@/entities/day';
import type { Airing, ChannelDay, DateSchedule, Day, DayRef, Phase } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { dayErrorMessage, useEditDay } from '@/features/edit-day';
import type { DayEdit, EditDone } from '@/features/edit-day';
import { getErrorMessage } from '@/shared/api';
import { formatShortDate, formatSpan } from '@/shared/lib/time';
import { ConfirmDialog, Dialog, ErrorState, Notice } from '@/shared/ui';

import { airsAt, WARNINGS } from '../model/words';

import { AiredTracks } from './aired-tracks';
import { AiringView } from './airing-view';
import type { AiringViewProps } from './airing-view';
import { ReplaceView } from './replace-view';
import { TracksView } from './tracks-view';

import styles from './airing-panel.module.css';

/** An airing that is open in the panel. */
export interface AiringTarget extends DayRef {
  readonly airing: Airing;
}

export interface AiringPanelProps {
  readonly target: AiringTarget;
  /** The date of the target. */
  readonly schedule: DateSchedule;
  /** Its channel and day. */
  readonly item: ChannelDay & { readonly day: Day };
  readonly minute: number;
  readonly programmes: readonly Programme[];
  /** The state of the last change of this day. */
  readonly status: ReactNode;
  readonly renderEpisodeLink: (
    episode: { readonly programmeId: string; readonly episodeId: string },
    text: string,
  ) => ReactNode;
  readonly onDone: (done: EditDone) => void;
  readonly onClose: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

type View = 'airing' | 'episode' | 'tracks';

const LOCKED: Record<Exclude<Phase, 'coming'>, string> = {
  past: 'This airing is over.',
  live: 'This airing is on now and can no longer be changed.',
  locked: 'This airing begins within a minute and can no longer be changed.',
};

/** Says that the airing is locked, and more loudly if that happened under the hands of the editor. */
function LockNotice({
  phase,
  surprised,
  dirty,
}: {
  readonly phase: Phase;
  readonly surprised: boolean;
  readonly dirty: boolean;
}): ReactNode {
  if (phase === 'coming') {
    return null;
  }
  return surprised ? (
    <Notice tone="danger">
      Too late to change: this airing has begun or begins within a minute.
      {dirty && ' What you typed is still here, but it can no longer be saved.'}
    </Notice>
  ) : (
    <Notice>{LOCKED[phase]}</Notice>
  );
}

/** Whether there are unsaved edits, and the way to drop them. */
function useUnsaved(report: AiringPanelProps['onUnsaved']) {
  const discard = useRef<(() => void) | null>(null);
  const [dirty, setDirty] = useState(false);
  return {
    dirty,
    discard: () => {
      discard.current?.();
    },
    onUnsaved: (next: (() => void) | null): void => {
      discard.current = next;
      setDirty(next !== null);
      report(next);
    },
  };
}

function useAiringPanel({ target, item, minute, onDone, onUnsaved }: AiringPanelProps) {
  const { day } = item;
  // What it was when last seen, for when someone else deletes it.
  const [seen, setSeen] = useState(target.airing);
  const found = day.airings.find(({ id }) => id === target.airing.id);
  if (found !== undefined && found !== seen) {
    setSeen(found);
  }
  const airing = found ?? seen;
  const detail = useQuery({
    ...dayQueries.airing(useDayRepository(), target, day.version, airing.id),
    enabled: found !== undefined,
    placeholderData: keepPreviousData,
  });
  const change = useEditDay();
  const run = (edit: DayEdit, then?: () => void): void => {
    change.mutate(
      { day, edit },
      {
        onSuccess: (done) => {
          onDone(done);
          then?.();
        },
      },
    );
  };
  const phase = phaseOf(airing, minute);
  // Opened while it could be changed: a lock that comes later is news.
  const [editable] = useState(phase === 'coming' && !item.channel.archived);
  return {
    airing,
    gone: found === undefined && !change.isPending,
    detail,
    change,
    run,
    phase,
    editable,
    unsaved: useUnsaved(onUnsaved),
  };
}

type PanelState = ReturnType<typeof useAiringPanel>;

function Notices({
  state,
  item,
  status,
}: {
  readonly state: PanelState;
  readonly item: AiringPanelProps['item'];
  readonly status: ReactNode;
}): ReactNode {
  const { airing, gone, change, phase, editable, unsaved } = state;
  const warning = item.day.warnings.find(({ airingId }) => airingId === airing.id);
  return (
    <>
      {gone && (
        <Notice tone="danger">
          This airing is no longer in the day: someone else deleted it or rebuilt the day. It cannot
          be changed any more.
        </Notice>
      )}
      <LockNotice phase={phase} surprised={editable} dirty={unsaved.dirty} />
      {change.isError && <Notice tone="danger">{dayErrorMessage(change.error)}</Notice>}
      {status}
      {warning?.blocking === true && (
        <Notice tone="danger">The day will not air: {WARNINGS[warning.code]}.</Notice>
      )}
    </>
  );
}

/** Moves the focus into a view that has just replaced another one. */
function Focused({
  turn,
  children,
}: {
  /** How many times the view has changed; 0 leaves the focus to the dialog. */
  readonly turn: number;
  readonly children: ReactNode;
}): ReactNode {
  const heading = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (turn > 0) {
      heading.current?.focus();
    }
  }, [turn]);
  return (
    <>
      <span ref={heading} tabIndex={-1} className={styles.anchor} />
      {children}
    </>
  );
}

const TITLES: Record<View, (title: string) => string> = {
  airing: (title) => title,
  episode: (title) => `Replace ${title}`,
  tracks: (title) => `Tracks of ${title}`,
};

/** The view on the screen, and a question before typed edits are lost. */
function useViews({ change, unsaved }: PanelState) {
  const [view, setView] = useState<View>('airing');
  const [turn, setTurn] = useState(0);
  // What to do once the unsaved edits may be dropped.
  const [leaving, setLeaving] = useState<{ readonly action: () => void } | null>(null);
  return {
    view,
    turn,
    show: (next: View): void => {
      change.reset();
      setView(next);
      setTurn(turn + 1);
    },
    /** Runs an action that would lose what is typed, after a question if something is. */
    guard: (action: () => void): void => {
      if (unsaved.dirty) {
        setLeaving({ action });
      } else {
        action();
      }
    },
    question: (
      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLeaving(null);
          }
        }}
        title="Discard your changes?"
        description="Your unsaved changes of this airing will be lost."
        confirmLabel="Discard"
        danger
        onConfirm={() => {
          unsaved.discard();
          setLeaving(null);
          leaving?.action();
        }}
      />
    ),
  };
}

interface ViewProps {
  readonly props: AiringPanelProps;
  readonly state: PanelState;
  readonly views: ReturnType<typeof useViews>;
}

function TracksError({ detail, gone }: Pick<PanelState, 'detail' | 'gone'>): ReactNode {
  return detail.isError && detail.data === undefined && !gone ? (
    <ErrorState
      title="Could not load the tracks"
      message={getErrorMessage(detail.error)}
      onRetry={() => {
        void detail.refetch();
      }}
    />
  ) : null;
}

function MainView({
  props,
  state,
  views,
  ...shared
}: ViewProps & Pick<AiringViewProps, 'notices' | 'locked' | 'pending'>): ReactNode {
  const { airing, detail, run, unsaved } = state;
  const { id: airingId, episodeId, programmeId } = airing;
  const { guard, show } = views;
  return (
    <AiringView
      {...shared}
      day={props.item.day}
      airing={airing}
      detail={detail.data}
      minute={props.minute}
      aired={
        <AiredTracks
          channelId={props.target.channelId}
          date={props.target.date}
          airing={airing}
          phase={state.phase}
          detail={detail.data}
        />
      }
      readOnly={!state.editable}
      failed={detail.isError}
      tracksError={<TracksError detail={detail} gone={state.gone} />}
      episodeLink={
        episodeId !== null &&
        programmeId !== null &&
        props.renderEpisodeLink({ programmeId, episodeId }, 'Open the episode')
      }
      onSlot={(slot) => {
        run({ type: 'move', airingId, slot }, unsaved.discard);
      }}
      onSwap={(withId) => {
        run({ type: 'swap', airingId, withId });
      }}
      onRefresh={() => {
        run({ type: 'refresh', airingId });
      }}
      onDelete={() => {
        run({ type: 'remove', airingId }, () => {
          unsaved.discard();
          props.onClose();
        });
      }}
      onReplace={() => {
        guard(() => {
          show('episode');
        });
      }}
      onTracks={() => {
        guard(() => {
          show('tracks');
        });
      }}
      onClose={() => {
        guard(props.onClose);
      }}
      onUnsaved={unsaved.onUnsaved}
    />
  );
}

function CurrentView({ props, state, views }: ViewProps): ReactNode {
  const { airing, detail, run } = state;
  const { schedule, item, programmes } = props;
  const back = (): void => {
    views.show('airing');
  };
  const shared = {
    notices: <Notices state={state} item={item} status={props.status} />,
    locked: state.phase !== 'coming' || state.gone,
    pending: state.change.isPending,
  };
  if (views.view === 'episode') {
    return (
      <ReplaceView
        {...shared}
        airing={airing}
        programmes={programmes}
        airsAt={(id) => airsAt(schedule, id)}
        onReplace={(episodeId) => {
          run({ type: 'episode', airingId: airing.id, episodeId }, back);
        }}
        onBack={back}
      />
    );
  }
  if (views.view === 'tracks' && detail.data !== undefined) {
    return (
      <TracksView
        {...shared}
        airing={detail.data}
        day={item.day}
        onSave={(keys, previous, onSaved) => {
          run({ type: 'tracks', airingId: airing.id, keys, previous }, () => {
            onSaved();
            back();
          });
        }}
        onBack={() => {
          views.guard(back);
        }}
        onUnsaved={state.unsaved.onUnsaved}
      />
    );
  }
  return <MainView {...shared} props={props} state={state} views={views} />;
}

/** The side panel of an airing: what it plays, and every change of the plan that starts from it. */
export function AiringPanel(props: AiringPanelProps): ReactNode {
  const { target, item, onClose } = props;
  const state = useAiringPanel(props);
  const views = useViews(state);
  const { airing } = state;
  return (
    <Dialog
      side={views.view === 'tracks' ? 'wide' : true}
      panes
      open
      onOpenChange={(open) => {
        if (!open) {
          views.guard(onClose);
        }
      }}
      title={TITLES[views.view](airing.programmeTitle)}
      description={`${episodeName(airing)}, ${formatSpan(airing)} on ${item.channel.title}, ${formatShortDate(target.date)}`}
    >
      <Focused turn={views.turn}>
        <CurrentView props={props} state={state} views={views} />
      </Focused>
      {views.question}
    </Dialog>
  );
}
