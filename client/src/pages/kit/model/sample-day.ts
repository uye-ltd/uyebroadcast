/** Airing or gap of the static day study. */
export interface SampleBlock {
  readonly start: number;
  readonly minutes: number;
  /** Absent for a gap. */
  readonly programme?: {
    readonly title: string;
    readonly color: string;
    readonly episode: string;
    readonly hard?: boolean;
  };
  readonly edited?: boolean;
  readonly outdated?: boolean;
  readonly tracks?: readonly string[];
}

export interface SampleChannel {
  readonly number: number;
  readonly name: string;
  readonly color: string;
  readonly blocks: readonly SampleBlock[];
}

/** Minute of the now-line, a minute before a start: that airing is already locked. */
export const SAMPLE_NOW = 15 * 60 + 29;

const PROGRAMMES = {
  drift: { title: 'Drift', color: '#6b9efd' },
  morning: { title: 'Утренний эфир', color: '#f57717' },
  crates: { title: 'Crates', color: '#d19308' },
  news: { title: 'Signals', color: '#a3a3a3', hard: true },
  club: { title: 'Club night', color: '#f86791', hard: true },
  dub: { title: 'Dub hours', color: '#38bd5a' },
  ambient: { title: 'Lost house', color: '#a987fd' },
  live: { title: 'Residents', color: '#fc6b60' },
  tape: { title: 'Tape loops', color: '#0cb9a6' },
} as const;

const TRACKS = [
  'DJ Healer, Great Escape',
  'Traumprinz, 2 The Sky',
  'Prime Minister of Doom, Mudshadow',
  'DJ Metatron, State of Me',
];

type Entry = readonly [
  name: keyof typeof PROGRAMMES | null,
  minutes: number,
  episode?: string,
  flags?: Pick<SampleBlock, 'edited' | 'outdated'>,
];

function dayOf(entries: readonly Entry[]): readonly SampleBlock[] {
  let start = 0;
  return entries.map(([name, minutes, episode = '1', flags]) => {
    const block: SampleBlock = {
      start,
      minutes,
      ...flags,
      ...(name === null ? {} : { programme: { ...PROGRAMMES[name], episode }, tracks: TRACKS }),
    };
    start += minutes;
    return block;
  });
}

/** Two channels with every state of a block. */
export const SAMPLE_CHANNELS: readonly SampleChannel[] = [
  {
    number: 1,
    name: 'Channel 1',
    color: '#2a4bff',
    blocks: dayOf([
      ['drift', 180, '18, Low tide'],
      ['ambient', 120, '7, Empty rooms'],
      ['tape', 60, '3'],
      ['morning', 180, '41, Среда'],
      ['news', 15, '120'],
      ['crates', 105, '12, Riga market'],
      ['dub', 120, '9, Echo unit'],
      ['news', 15, '121'],
      ['crates', 45, '13, Tapes from Omsk'],
      ['live', 90, '5, Yurets', { edited: true }],
      ['tape', 30, '4', { outdated: true }],
      ['drift', 120, '19, Harbour lights', { outdated: true }],
      ['news', 15, '122', { edited: true }],
      ['dub', 105, '10, Version', { edited: true, outdated: true }],
      ['club', 240, '27, Basement'],
    ]),
  },
  {
    number: 2,
    name: 'Channel 2',
    color: '#ff0000',
    blocks: dayOf([
      ['club', 120, '26, Warehouse'],
      ['drift', 240, '17, Night bus'],
      ['tape', 60, '2'],
      ['crates', 120, '11, Belgrade'],
      ['ambient', 180, '6, Planet uterus'],
      ['dub', 60, '8, Dubplates'],
      ['live', 120, '4, Random selection'],
      ['news', 15, '121'],
      ['ambient', 105, '8, Corridor'],
      [null, 60],
      ['morning', 60, '42, Повтор'],
      ['crates', 120, '14, Best of'],
      ['live', 180, '6, Closing set'],
    ]),
  },
];
