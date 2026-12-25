/** A track of the catalogue, or the copy an episode keeps of it. */
export interface Track {
  /** `<source>:<source key>`; stable, unlike the catalogue's numeric ID. */
  readonly key: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly durationMs: number | null;
  readonly releaseTitle: string | null;
  readonly year: number | null;
  readonly label: string | null;
  /** Picture on the host of the source. */
  readonly coverUrl: string | null;
  /** Whether the server has audio for it. */
  readonly playable: boolean;
}

/** Transport shape of a track, shared by the catalogue and the episodes. */
export interface TrackDto {
  readonly key: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly duration_ms: number | null;
  readonly release_title: string | null;
  readonly year: number | null;
  readonly label: string | null;
  readonly cover_url: string | null;
  readonly playable: boolean;
}

/** Maps a transport track to the domain one. */
export const toTrack = (dto: TrackDto): Track => ({
  key: dto.key,
  title: dto.title,
  artists: dto.artists,
  durationMs: dto.duration_ms,
  releaseTitle: dto.release_title,
  year: dto.year,
  label: dto.label,
  coverUrl: dto.cover_url,
  playable: dto.playable,
});

/** Artists in one line. */
export const artistLine = (artists: readonly string[]): string =>
  artists.length === 0 ? 'Unknown artist' : artists.join(', ');
