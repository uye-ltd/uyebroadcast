import type { ReleaseOut, ReleaseTrackOut, TrackOut } from '@/shared/api';

const ARTISTS = [
  'Аквариум',
  'Кино',
  'Молчат Дома',
  'Boards of Canada',
  'Дайте танк (!)',
  'Electroforez',
  'Мегаполис',
  'Stereolab',
] as const;

const TITLES = [
  'Ночной трамвай',
  'Дождь над проспектом Мира и все огни большого города, которые никогда не гаснут до утра',
  'Roygbiv',
  'Платформа',
  'Тихий час',
  'French Disko',
  'Снег',
  'Последний поезд на север',
  'Радио',
  'Морская фигура замри',
] as const;

const LABELS = ['Мелодия', 'Warp Records', 'Отделение Выход', 'Duophonic'] as const;
const TAGS = ['ambient', 'post-punk', 'synth-pop', 'krautrock', 'dub'] as const;

const RELEASE_SIZE = 6;
const TRACKS = 180;

const at = <T>(list: readonly [T, ...T[]], index: number): T =>
  list[index % list.length] ?? list[0];

/** A flat square of one hue, so that mocks show covers without another host. */
const cover = (index: number): string | null =>
  index % 7 === 3
    ? null
    : `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="hsl(${String((index * 67) % 360)} 45% 40%)"/><circle cx="32" cy="32" r="14" fill="#000"/></svg>`,
      )}`;

/** A track of the mock catalogue with what the search filters on. */
export interface MockTrack extends TrackOut {
  readonly tag: string;
  readonly release: number;
}

export const TRACK_LIST: readonly MockTrack[] = Array.from({ length: TRACKS }, (_, index) => {
  const release = Math.floor(index / RELEASE_SIZE);
  const title = at(TITLES, index);
  const version = Math.floor(index / TITLES.length);
  return {
    key: `spotify:mock${String(index)}`,
    track_id: index + 1,
    title: version === 0 ? title : `${title} (${String(version + 1)})`,
    artists: [at(ARTISTS, release)],
    // Every 23rd track has no duration, as happens in the real catalogue.
    duration_ms: index % 23 === 11 ? null : 150_000 + ((index * 37_000) % 190_000),
    isrc: null,
    release_title: `${at(TITLES, release + 3)}, том ${String(release + 1)}`,
    year: 1984 + (release % 35),
    label: at(LABELS, release),
    cover_url: cover(release),
    playable: index % 9 !== 4,
    tag: at(TAGS, release),
    release,
  };
});

const KNOWN = TRACK_LIST.filter((track) => track.duration_ms !== null);

/** Tracks of the catalogue from `offset` on that fill the minutes. */
export function tracksFor(minutes: number, offset: number): readonly TrackOut[] {
  const tracks: TrackOut[] = [];
  let left = minutes * 60_000;
  for (let index = offset; left > 0; index += 1) {
    const track = KNOWN[index % KNOWN.length];
    left -= track?.duration_ms ?? left;
    tracks.push(...(track === undefined ? [] : [track]));
  }
  return tracks;
}

export interface MockRelease extends ReleaseOut {
  readonly tracks: readonly ReleaseTrackOut[];
}

export const RELEASE_LIST: readonly MockRelease[] = Array.from(
  { length: TRACKS / RELEASE_SIZE },
  (_, release) => {
    const tracks = TRACK_LIST.filter((track) => track.release === release);
    const [first] = tracks;
    if (first === undefined) {
      throw new Error('A mock release has no tracks');
    }
    const incomplete = release % 5 === 1;
    return {
      source: 'spotify',
      release_key: `album${String(release)}`,
      title: first.release_title ?? '',
      artists: first.artists,
      type: 'album',
      released: null,
      year: first.year,
      label: first.label,
      label_key: (first.label ?? '').toLowerCase(),
      cover_url: first.cover_url,
      url: null,
      is_main: true,
      track_count: tracks.length,
      total_tracks: tracks.length + (incomplete ? 2 : 0),
      duration_ms: tracks.reduce((total, track) => total + (track.duration_ms ?? 0), 0),
      incomplete,
      tracks: tracks.map((track, index) => ({
        position: index + 1,
        disc_number: 1,
        track_number: index + 1,
        track,
      })),
    };
  },
);

export const TAG_NAMES: readonly string[] = TAGS;
export const LABEL_NAMES: readonly string[] = LABELS;
