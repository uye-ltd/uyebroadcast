import type { Channel, ChannelData } from './channel';

/** Port for channels. A change at an old `version` fails with `stale_version`. */
export interface ChannelRepository {
  /** All channels, archived ones too, in their order. */
  list(): Promise<readonly Channel[]>;
  create(data: ChannelData): Promise<Channel>;
  update(id: number, data: ChannelData, version: number): Promise<Channel>;
  setArchived(id: number, archived: boolean): Promise<Channel>;
}
