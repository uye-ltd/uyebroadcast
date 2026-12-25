import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LoadMore } from '@/shared/ui';

describe('LoadMore', () => {
  it('loads when its end comes into view', () => {
    const onMore = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        readonly seen: (entries: readonly { isIntersecting: boolean }[]) => void;
        constructor(seen: (entries: readonly { isIntersecting: boolean }[]) => void) {
          this.seen = seen;
        }
        observe(): void {
          this.seen([{ isIntersecting: true }]);
        }
        disconnect(): void {
          // Nothing to release in the fake.
        }
      },
    );

    render(<LoadMore more loading={false} onMore={onMore} />);

    expect(onMore).toHaveBeenCalledOnce();
  });

  it('waits while a page is loading and disappears after the last one', () => {
    const view = render(<LoadMore more loading onMore={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Loading' })).toHaveAttribute('aria-disabled');

    view.rerender(<LoadMore more={false} loading={false} onMore={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
