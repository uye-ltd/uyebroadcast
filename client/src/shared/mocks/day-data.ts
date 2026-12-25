import { copyOf, dateIn, savePlan } from './day-engine';
import type { StoredPlan } from './day-engine';
import type { Store } from './schedule-store';

type Flag = 'manual' | 'outdated' | 'short';

/** An episode in the order of a day, or a hole with its reason; the minutes come from either. */
type Entry =
  | readonly [programme: string, number: number, flag?: Flag]
  | readonly [reason: StoredPlan['holes'][number]['reason'], minutes: number];

const REASONS = new Set(['uncovered', 'no_episode', 'missed', 'removed']);

/** Puts a day together from episodes one after another. */
function plan(store: Store, channelId: number, date: string, entries: readonly Entry[]) {
  let start = 0;
  const airings: StoredPlan['airings'][number][] = [];
  const holes: StoredPlan['holes'][number][] = [];
  for (const [name, amount, flag] of entries) {
    if (REASONS.has(name)) {
      const reason = name as StoredPlan['holes'][number]['reason'];
      // `removed` is what no reason of the builder explains.
      holes.push(...(reason === 'removed' ? [] : [{ start, end: start + amount, reason }]));
      start += amount;
      continue;
    }
    const programme = [...store.programmes.values()].find(({ title }) => title === name);
    const episode = [...store.episodes.values()].find(
      (item) => item.programme_id === programme?.id && item.number === amount,
    );
    if (programme === undefined || episode === undefined) {
      throw new Error(`No mock episode ${name} ${String(amount)}`);
    }
    const end = start + programme.duration_minutes;
    const airing = copyOf(store, episode, { start, end }, flag === 'manual');
    airings.push({
      ...airing,
      copied: flag === 'outdated' ? airing.copied - 1 : airing.copied,
      tracks: flag === 'short' ? airing.tracks.slice(0, 6) : airing.tracks,
    });
    start = end;
  }
  return savePlan(store, { channelId, date, version: 1, author: 'uyecast', holes, airings });
}

const FULL: readonly Entry[] = [
  ['Lost house', 7],
  ['Echo unit', 18],
  ['Утренний эфир', 41],
  ['Crates', 12],
  ['Tape loops', 3],
  ['Signals', 120],
  ['Harbour', 5],
  ['Dub hours', 9, 'manual'],
  ['Echo unit', 19],
  ['Crates', 13, 'outdated'],
  ['Club night', 27],
];

/**
 * Days around the current one. Yesterday is over. Today is on the air on the first channel, and the
 * second one waits to be sent, since its hole has passed. Tomorrow the second channel has two holes
 * and an airing with too few tracks. Nothing later is built.
 */
export function seedPlans(store: Store): void {
  plan(store, 1, dateIn(-1), FULL);
  plan(store, 2, dateIn(-1), [
    ['Lost house', 6],
    ['no_episode', 180],
    ['Утренний эфир', 42],
    ['Residents', 4],
    ['Residents', 5],
    ['uncovered', 720],
  ]);
  plan(store, 1, dateIn(0), FULL);
  const waiting = plan(store, 2, dateIn(0), [
    ['no_episode', 60],
    ['Tape loops', 2],
    ['Residents', 4],
    ['Crates', 11],
    ['Утренний эфир', 42],
    ['Dub hours', 8],
    ['Lost house', 6],
    ['Residents', 5, 'manual'],
    ['Crates', 14],
    ['Club night', 26],
    ['Echo unit', 17],
  ]);
  // Built before the time of the hole passed; nothing has sent it since.
  store.plans.set(`2:${waiting.date}`, { ...waiting, ready: false, sentVersion: null });
  plan(store, 1, dateIn(1), FULL);
  plan(store, 2, dateIn(1), [
    ['Club night', 26],
    ['Echo unit', 17],
    ['Crates', 11],
    ['Tape loops', 2],
    ['no_episode', 60],
    ['Residents', 4],
    ['Dub hours', 8],
    ['Утренний эфир', 42, 'short'],
    ['removed', 90],
    ['Lost house', 6],
    ['Crates', 14],
  ]);
}
