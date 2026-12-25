import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { channelQueries, useChannelRepository } from '@/entities/channel';
import type { Channel } from '@/entities/channel';
import { ChannelPanel, useArchiveChannel, useMoveChannel } from '@/features/edit-channel';
import { getErrorMessage } from '@/shared/api';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Notice,
  Page,
  Spinner,
  useToast,
} from '@/shared/ui';

import styles from './channel-list.module.css';

export interface ChannelListProps {
  /** Draws the link to the rules of a channel. */
  readonly renderRulesLink: (channel: Channel) => ReactNode;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

interface RowActions {
  readonly edit: (channel: Channel) => void;
  readonly retire: (channel: Channel) => void;
  readonly move: (id: number, by: -1 | 1) => void;
}

const details = (channel: Channel): string =>
  [
    channel.slug,
    channel.crossfadeSeconds === 0
      ? 'no crossfade'
      : `crossfade ${String(channel.crossfadeSeconds)} s`,
    ...(channel.tags.length === 0 ? [] : [`tags: ${channel.tags.join(', ')}`]),
  ].join(', ');

function Row({
  channel,
  place,
  count,
  busy,
  actions,
  renderRulesLink,
}: {
  readonly channel: Channel;
  readonly place: number;
  readonly count: number;
  readonly busy: boolean;
  readonly actions: RowActions;
  readonly renderRulesLink: ChannelListProps['renderRulesLink'];
}): ReactNode {
  return (
    <li className={styles.row} style={{ '--channel': channel.color } as CSSProperties}>
      <div className={styles.name}>
        <h3 className={styles.title}>{channel.title}</h3>
        <p className={styles.details}>
          {channel.color === 'blue' ? 'Blue' : 'Red'}, {details(channel)}
        </p>
      </div>
      <div className={styles.keys}>
        {channel.archived ? (
          <Button
            size="sm"
            aria-label={`Restore ${channel.title}`}
            onClick={() => {
              actions.retire(channel);
            }}
          >
            Restore
          </Button>
        ) : (
          <>
            <IconButton
              size="sm"
              icon="arrow-up"
              label={`Move ${channel.title} up`}
              disabled={busy || place === 0}
              onClick={() => {
                actions.move(channel.id, -1);
              }}
            />
            <IconButton
              size="sm"
              icon="arrow-down"
              label={`Move ${channel.title} down`}
              disabled={busy || place === count - 1}
              onClick={() => {
                actions.move(channel.id, 1);
              }}
            />
            {renderRulesLink(channel)}
            <Button
              size="sm"
              aria-label={`Edit ${channel.title}`}
              onClick={() => {
                actions.edit(channel);
              }}
            >
              Edit
            </Button>
            <Button
              size="sm"
              aria-label={`Archive ${channel.title}`}
              disabled={count === 1}
              onClick={() => {
                actions.retire(channel);
              }}
            >
              Archive
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function RetireDialog({
  channel,
  onClose,
}: {
  readonly channel: Channel;
  readonly onClose: () => void;
}): ReactNode {
  const archive = useArchiveChannel();
  const toast = useToast();
  const verb = channel.archived ? 'Restore' : 'Archive';
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={`${verb} ${channel.title}?`}
      description={
        channel.archived
          ? 'It goes back on the radio. The radio stream restarts: every channel is silent for a few seconds.'
          : 'It goes off the radio; its rules are kept. The radio stream restarts: every channel is silent for a few seconds.'
      }
      confirmLabel={verb}
      danger={!channel.archived}
      pending={archive.isPending}
      onConfirm={() => {
        archive.mutate(
          { id: channel.id, archived: !channel.archived },
          {
            onSuccess: () => {
              toast({ title: channel.archived ? 'Restored' : 'Archived' });
            },
            onError: (error) => {
              toast({
                title: `Could not ${verb.toLowerCase()}`,
                description: getErrorMessage(error),
                danger: true,
              });
            },
            onSettled: onClose,
          },
        );
      }}
    />
  );
}

function Channels({
  channels,
  renderRulesLink,
  actions,
  busy,
}: {
  readonly channels: readonly Channel[];
  readonly renderRulesLink: ChannelListProps['renderRulesLink'];
  readonly actions: RowActions;
  readonly busy: boolean;
}): ReactNode {
  const active = channels.filter((channel) => !channel.archived);
  const archived = channels.filter((channel) => channel.archived);
  if (channels.length === 0) {
    return (
      <EmptyState title="No channels yet">
        A channel is one stream of the radio. Each one has its own rules and its own day.
      </EmptyState>
    );
  }
  const list = (items: readonly Channel[], label: string): ReactNode => (
    <ol className={styles.list} aria-label={label}>
      {items.map((channel, place) => (
        <Row
          key={channel.id}
          channel={channel}
          place={place}
          count={items.length}
          busy={busy}
          actions={actions}
          renderRulesLink={renderRulesLink}
        />
      ))}
    </ol>
  );
  return (
    <>
      {list(active, 'Channels')}
      {archived.length > 0 && (
        <section className={styles.archived}>
          <h2 className={styles.heading}>Archived</h2>
          {list(archived, 'Archived channels')}
        </section>
      )}
    </>
  );
}

/** The channels screen: the list in its order, and the panel of one channel. */
export function ChannelList({ renderRulesLink, onUnsaved }: ChannelListProps): ReactNode {
  const query = useQuery(channelQueries.list(useChannelRepository()));
  const move = useMoveChannel();
  // `'new'` or the ID of the channel in the panel.
  const [edited, setEdited] = useState<number | 'new' | null>(null);
  const [retiring, setRetiring] = useState<Channel | null>(null);
  const channels = query.data ?? [];
  const channel = channels.find((item) => item.id === edited) ?? null;
  const content = (): ReactNode => {
    if (query.isPending) {
      return <Spinner label="Loading channels" />;
    }
    if (query.data === undefined) {
      return (
        <ErrorState
          title="Could not load the channels"
          message={getErrorMessage(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      );
    }
    return (
      <Channels
        channels={channels}
        renderRulesLink={renderRulesLink}
        busy={move.isPending}
        actions={{
          edit: (item) => {
            setEdited(item.id);
          },
          retire: setRetiring,
          move: (id, by) => {
            move.mutate({ channels: channels.filter((item) => !item.archived), id, by });
          },
        }}
      />
    );
  };
  return (
    <Page
      title="Channels"
      actions={
        <Button
          variant="primary"
          disabled={query.data === undefined}
          onClick={() => {
            setEdited('new');
          }}
        >
          New channel
        </Button>
      }
    >
      <div className={styles.root}>
        <p className={styles.note}>
          Adding, archiving or restoring a channel, changing its slug, or switching crossfade on or
          off restarts the radio stream: every channel is silent for a few seconds. Title, colour,
          tags and order do not.
        </p>
        {move.isError && (
          <Notice tone="danger">
            The new order was saved only in part. {getErrorMessage(move.error)}. Check the list and
            move again.
          </Notice>
        )}
        {content()}
      </div>
      {(edited === 'new' || channel !== null) && (
        <ChannelPanel
          key={edited}
          channel={channel}
          nextOrder={Math.max(0, ...channels.map((item) => item.sortOrder)) + 1}
          onClose={() => {
            setEdited(null);
          }}
          onUnsaved={onUnsaved}
        />
      )}
      {retiring !== null && (
        <RetireDialog
          channel={retiring}
          onClose={() => {
            setRetiring(null);
          }}
        />
      )}
    </Page>
  );
}
