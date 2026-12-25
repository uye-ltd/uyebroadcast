import { http, HttpResponse } from 'msw';

import { LABEL_NAMES, RELEASE_LIST, TAG_NAMES, TRACK_LIST } from './catalogue-data';
import type { MockTrack } from './catalogue-data';
import { problem } from './problem';

/** Words of the query must each begin some word of the text, as the server searches. */
const matches = (q: string | null, ...texts: readonly (string | null)[]): boolean => {
  const words = texts.join(' ').toLowerCase().split(/\s+/);
  return (q ?? '')
    .toLowerCase()
    .split(/\s+/)
    .every((part) => words.some((word) => word.startsWith(part)));
};

/** One page of a list; the cursor is the offset of the next one. */
export function page<T>(items: readonly T[], url: URL) {
  const from = Number(url.searchParams.get('cursor') ?? 0);
  const limit = Number(url.searchParams.get('limit') ?? 50);
  return {
    items: items.slice(from, from + limit),
    next_cursor: from + limit < items.length ? String(from + limit) : null,
  };
}

const within = (value: number | null, from: string | null, to: string | null): boolean => {
  if (from === null && to === null) {
    return true;
  }
  return value !== null && value >= Number(from ?? 0) && value <= Number(to ?? Infinity);
};

const anyOf = (chosen: readonly string[], value: string): boolean =>
  chosen.length === 0 || chosen.includes(value.toLowerCase());

const found = (track: MockTrack, query: URLSearchParams): boolean =>
  matches(query.get('q'), track.title, ...track.artists, track.release_title) &&
  anyOf(query.getAll('tags'), track.tag) &&
  anyOf(query.getAll('label_keys'), track.label ?? '') &&
  within(track.year, query.get('year_from'), query.get('year_to')) &&
  within(track.duration_ms, query.get('duration_min_ms'), query.get('duration_max_ms'));

const facet = (kind: 'tag' | 'label', name: string) => ({
  kind,
  key: name.toLowerCase(),
  name,
  tracks: TRACK_LIST.filter((track) => (kind === 'tag' ? track.tag : track.label) === name).length,
});

/** A second of silence repeated: a WAV file of 8 kHz, one byte a sample. */
function silence(seconds: number): ArrayBuffer {
  const samples = 8000 * seconds;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(view.buffer, 44).fill(128);
  return view.buffer;
}

/** Handlers of the catalogue and the audio. */
export function catalogueHandlers(api: string) {
  return [
    http.get(`${api}/catalogue/tracks`, ({ request }) => {
      const url = new URL(request.url);
      const tracks = TRACK_LIST.filter((track) => found(track, url.searchParams));
      return HttpResponse.json(page(tracks, url));
    }),
    http.get(`${api}/catalogue/releases`, ({ request }) => {
      const url = new URL(request.url);
      const year = url.searchParams.get('year');
      const label = url.searchParams.get('label');
      const releases = RELEASE_LIST.filter(
        (release) =>
          matches(url.searchParams.get('q'), release.title, ...release.artists) &&
          within(release.year, year, year) &&
          matches(label, release.label),
      );
      return HttpResponse.json(page(releases, url));
    }),
    http.get(`${api}/catalogue/releases/:source/:key`, ({ params }) => {
      const release = RELEASE_LIST.find((item) => item.release_key === params['key']);
      return release === undefined
        ? problem(404, 'release_not_found', 'There is no such release')
        : HttpResponse.json(release);
    }),
    http.get(`${api}/catalogue/facets`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const kind = query.get('kind') === 'label' ? 'label' : 'tag';
      const names = kind === 'tag' ? TAG_NAMES : LABEL_NAMES;
      return HttpResponse.json({
        items: names.filter((name) => matches(query.get('q'), name)).map((n) => facet(kind, n)),
      });
    }),
    http.get(`${api}/audio/:key`, () =>
      HttpResponse.arrayBuffer(silence(30), { headers: { 'Content-Type': 'audio/wav' } }),
    ),
  ];
}
