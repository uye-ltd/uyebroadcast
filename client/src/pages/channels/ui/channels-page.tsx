import { Link, useBlocker } from '@tanstack/react-router';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { LeaveGuard } from '@/shared/ui';
import { ChannelList } from '@/widgets/channel-list';

import styles from './channels-page.module.css';

/** Channels of the radio; leaving with unsaved edits asks first. */
export function ChannelsPage(): ReactNode {
  const unsaved = useRef<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved.current !== null,
    enableBeforeUnload: () => unsaved.current !== null,
    withResolver: true,
  });
  return (
    <>
      <ChannelList
        onUnsaved={(discard) => {
          unsaved.current = discard;
        }}
        renderRulesLink={(channel) => (
          <Link
            to="/rules"
            search={{ channel: channel.id }}
            className={styles.link}
            aria-label={`Rules of ${channel.title}`}
          >
            Rules
          </Link>
        )}
      />
      <LeaveGuard
        open={blocker.status === 'blocked'}
        onStay={() => blocker.reset?.()}
        onLeave={() => {
          unsaved.current?.();
          blocker.proceed?.();
        }}
      />
    </>
  );
}
