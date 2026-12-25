import { http, HttpResponse } from 'msw';

import type { ChannelIn, ChannelOut, ChannelUpdate } from '@/shared/api';

import { problem } from './problem';
import type { Store } from './schedule-store';

const missing = () => problem(404, 'channel_not_found', 'There is no such channel');
const taken = () => problem(409, 'slug_taken', 'Another channel has this slug');

const slugTaken = (store: Store, slug: string, except: number): boolean =>
  [...store.channels.values()].some((item) => item.slug === slug && item.id !== except);

const fieldsOf = (body: ChannelIn, slug: string) => ({
  title: body.title,
  slug: body.slug ?? slug,
  color: body.color,
  crossfade_seconds: body.crossfade_seconds ?? 0,
  crossfade: (body.crossfade_seconds ?? 0) > 0,
  tags: body.tags ?? [],
  sort_order: body.sort_order ?? 0,
});

const active = (store: Store): ChannelOut[] =>
  [...store.channels.values()].filter((item) => item.archived_at === null);

/** Handlers of channels. */
export function channelHandlers(api: string, store: Store) {
  const find = (id: unknown): ChannelOut | undefined => store.channels.get(Number(id));
  const keep = (channel: ChannelOut, status = 200) => {
    store.channels.set(channel.id, channel);
    return HttpResponse.json(channel, { status });
  };
  const archive = (action: 'archive' | 'unarchive') =>
    http.post(`${api}/channels/:id/${action}`, ({ params }) => {
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      if (action === 'archive' && active(store).length === 1) {
        return problem(409, 'last_channel', 'The last active channel cannot be archived');
      }
      const at = action === 'archive' ? '2026-12-25T00:00:00Z' : null;
      return keep({ ...current, archived_at: at, version: current.version + 1 });
    });
  return [
    http.get(`${api}/channels`, () =>
      HttpResponse.json({
        items: [...store.channels.values()].toSorted(
          (a, b) => a.sort_order - b.sort_order || a.id - b.id,
        ),
      }),
    ),
    http.post(`${api}/channels`, async ({ request }) => {
      const body = (await request.json()) as ChannelIn;
      const id = Math.max(0, ...store.channels.keys()) + 1;
      const slug = body.slug ?? `channel-${String(id)}`;
      if (slugTaken(store, slug, id)) {
        return taken();
      }
      return keep({ id, version: 1, archived_at: null, ...fieldsOf(body, slug) }, 201);
    }),
    http.put(`${api}/channels/:id`, async ({ params, request }) => {
      const body = (await request.json()) as ChannelUpdate;
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      if (current.version !== body.version) {
        return problem(409, 'stale_version', 'Someone else changed it; reload and try again');
      }
      if (slugTaken(store, body.slug ?? current.slug, current.id)) {
        return taken();
      }
      return keep({ ...current, ...fieldsOf(body, current.slug), version: current.version + 1 });
    }),
    archive('archive'),
    archive('unarchive'),
  ];
}
