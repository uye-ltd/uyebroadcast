import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CoverImage } from '@/shared/ui';

describe('CoverImage', () => {
  it('loads lazily without a referrer and falls back to an empty square', () => {
    render(<CoverImage src="https://i.scdn.co/image/x" />);
    // The picture is decorative: it has no name of its own.
    const image = screen.getByRole('presentation');

    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(image).toHaveAttribute('loading', 'lazy');
    fireEvent.error(image);
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });
});
