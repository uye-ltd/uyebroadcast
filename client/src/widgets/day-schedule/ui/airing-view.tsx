import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Airing, AiringDetail, Day, Slot } from '@/entities/day';
import { OrderForm, SlotForm } from '@/features/edit-day';
import { formatSpan } from '@/shared/lib/time';
import { Button, ConfirmDialog, DialogPane, Notice, Spinner } from '@/shared/ui';

import { AiringMeter, AiringTracks } from './airing-facts';

import styles from './airing-panel.module.css';

export interface AiringViewProps {
  readonly day: Day;
  readonly airing: Airing;
  /** With the tracks; absent while they load. */
  readonly detail: AiringDetail | undefined;
  readonly minute: number;
  /** The tracks could not be read. */
  readonly failed: boolean;
  /** Why, and the key to try again. */
  readonly tracksError: ReactNode;
  readonly notices: ReactNode;
  /** It can never be changed from here: it was locked when the panel was opened. */
  readonly readOnly: boolean;
  /** Too late to change it now. */
  readonly locked: boolean;
  readonly pending: boolean;
  readonly episodeLink: ReactNode;
  /** What was on air, beside the plan; nothing before the airing begins. */
  readonly aired: ReactNode;
  readonly onSlot: (slot: Slot) => void;
  readonly onSwap: (withId: string) => void;
  readonly onRefresh: () => void;
  readonly onDelete: () => void;
  readonly onReplace: () => void;
  readonly onTracks: () => void;
  readonly onClose: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

function Outdated({
  airing,
  locked,
  pending,
  onRefresh,
}: Pick<AiringViewProps, 'airing' | 'locked' | 'pending' | 'onRefresh'>): ReactNode {
  return (
    <Notice
      actions={
        <Button size="sm" disabled={locked || pending} onClick={onRefresh}>
          Update from the episode
        </Button>
      }
    >
      The episode has changed since it was put here. Updating copies its title, cover, and tracks
      again
      {airing.manual ? ' and drops the tracks changed by hand' : ''}. It cannot be undone.
    </Notice>
  );
}

function Deletion({
  day,
  airing,
  asking,
  onAnswer,
}: {
  readonly day: Day;
  readonly airing: Airing;
  readonly asking: boolean;
  readonly onAnswer: (confirmed: boolean) => void;
}): ReactNode {
  return (
    <ConfirmDialog
      open={asking}
      onOpenChange={(open) => {
        if (!open) {
          onAnswer(false);
        }
      }}
      title="Delete the airing?"
      description={`Leaves ${formatSpan(airing)} empty. The day does not go on air until that is filled${
        day.sentVersion === null ? '' : '; the radio keeps the version before'
      }.`}
      confirmLabel="Delete"
      danger
      onConfirm={() => {
        onAnswer(true);
      }}
    />
  );
}

function Edits(props: AiringViewProps): ReactNode {
  const { day, airing, minute, locked, pending } = props;
  return (
    <>
      <SlotForm
        day={day}
        airing={airing}
        minute={minute}
        locked={locked}
        pending={pending}
        onSave={props.onSlot}
        onUnsaved={props.onUnsaved}
      />
      <OrderForm
        day={day}
        airing={airing}
        minute={minute}
        disabled={locked || pending}
        onSwap={props.onSwap}
      />
    </>
  );
}

function Tracks({
  detail,
  failed,
  tracksError,
  readOnly,
  locked,
  pending,
  onTracks,
}: AiringViewProps): ReactNode {
  return (
    <section className={styles.group} aria-label="Tracks">
      <div className={styles.heading}>
        <h3 className={styles.headingText}>Tracks</h3>
        {!readOnly && (
          <Button size="sm" disabled={locked || pending || detail === undefined} onClick={onTracks}>
            Change for this airing
          </Button>
        )}
      </div>
      {tracksError}
      {detail !== undefined && <AiringTracks airing={detail} />}
      {detail === undefined && !failed && <Spinner label="Loading the tracks" />}
    </section>
  );
}

/** What can be changed, or only the facts once it is too late. */
function Body(props: AiringViewProps): ReactNode {
  const { airing, episodeLink, locked, pending } = props;
  if (props.readOnly) {
    return (
      <>
        <AiringMeter airing={airing} />
        {episodeLink}
      </>
    );
  }
  return (
    <>
      {airing.outdated && <Outdated {...props} />}
      <section className={styles.group} aria-label="Episode">
        <div className={styles.heading}>
          <h3 className={styles.headingText}>Episode</h3>
          <Button size="sm" disabled={locked || pending} onClick={props.onReplace}>
            Replace
          </Button>
        </div>
        <AiringMeter airing={airing} />
      </section>
      {episodeLink}
      <Edits {...props} />
    </>
  );
}

/** An airing: what it plays, and every change of it. */
export function AiringView(props: AiringViewProps): ReactNode {
  const { notices, readOnly, locked, pending } = props;
  const [asking, setAsking] = useState(false);
  return (
    <DialogPane
      actions={
        <>
          {!readOnly && (
            <span className={styles.delete}>
              <Button
                variant="danger"
                disabled={locked || pending}
                onClick={() => {
                  setAsking(true);
                }}
              >
                Delete
              </Button>
            </span>
          )}
          <Button onClick={props.onClose}>Close</Button>
        </>
      }
    >
      <div className={styles.content}>
        {notices}
        <Body {...props} />
        {props.aired}
        <Tracks {...props} />
      </div>
      <Deletion
        day={props.day}
        airing={props.airing}
        asking={asking}
        onAnswer={(confirmed) => {
          setAsking(false);
          if (confirmed) {
            props.onDelete();
          }
        }}
      />
    </DialogPane>
  );
}
