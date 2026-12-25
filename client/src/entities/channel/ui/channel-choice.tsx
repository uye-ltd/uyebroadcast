import type { ReactNode } from 'react';

import { SegmentedControl, Select } from '@/shared/ui';

import type { Channel } from '../model/channel';

import styles from './channel-choice.module.css';

/** Choice of a channel: keys while they fit a narrow screen side by side, a list otherwise. */
export function ChannelChoice({
  channels,
  value,
  onChange,
}: {
  readonly channels: readonly Channel[];
  readonly value: number;
  readonly onChange: (channel: number) => void;
}): ReactNode {
  const options = channels.map((channel) => ({ value: channel.id, label: channel.title }));
  const short = options.map(({ label }) => label).join('').length <= 24 && options.length <= 4;
  return short ? (
    <SegmentedControl label="Channel" options={options} value={value} onValueChange={onChange} />
  ) : (
    <div className={styles.list}>
      <Select label="Channel" hideLabel options={options} value={value} onValueChange={onChange} />
    </div>
  );
}
