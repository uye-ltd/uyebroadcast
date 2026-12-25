import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { PlaybackProvider } from '@/entities/playback';
import type { Track } from '@/entities/track';
import { appendTracks, TracklistEditor } from '@/features/edit-tracklist';
import { UiProvider } from '@/shared/ui';

const track = (title: string): Track => ({
  key: title,
  title,
  artists: ['A'],
  durationMs: 1000,
  releaseTitle: null,
  year: null,
  label: null,
  coverUrl: null,
  playable: true,
});

function Editor(): ReactNode {
  const [items, setItems] = useState(() =>
    appendTracks([], [track('one'), track('two'), track('three')]),
  );
  return (
    <UiProvider>
      <PlaybackProvider>
        <TracklistEditor items={items} onChange={setItems} />
      </PlaybackProvider>
    </UiProvider>
  );
}

const order = (): string[] =>
  screen
    .getAllByRole('button', { name: /^Reorder/ })
    .map((key) => key.getAttribute('aria-label')?.split(/[ ,]/)[1] ?? '');

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('TracklistEditor', () => {
  it('moves a track that is dragged by its handle onto another', async () => {
    render(<Editor />);
    const [first, , third] = screen.getAllByRole('listitem');
    const [handle] = screen.getAllByRole('button', { name: /^Reorder/ });
    if (first === undefined || third === undefined || handle === undefined) {
      throw new Error('Expected three rows');
    }
    // The drag starts on the handle: the library asks what is under the pointer.
    document.elementFromPoint = () => handle;
    // Not in the test DOM; the library hides what lies over the pointer after a drop.
    document.elementsFromPoint = () => [handle];
    const dataTransfer = new DataTransfer();

    fireEvent.dragStart(first, { dataTransfer });
    await nextFrame();
    fireEvent.dragEnter(third, { dataTransfer, clientY: 100 });
    fireEvent.dragOver(third, { dataTransfer, clientY: 100 });
    await nextFrame();
    fireEvent.drop(third, { dataTransfer, clientY: 100 });

    // Rows have no height here, so both edges are as close and the upper one wins.
    expect(order()).toEqual(['two', 'one', 'three']);
  });
});
