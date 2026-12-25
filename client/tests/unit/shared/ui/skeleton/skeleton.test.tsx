import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Skeleton } from '@/shared/ui/skeleton/skeleton';

describe('Skeleton', () => {
  it('announces what is loading', () => {
    render(<Skeleton label="Loading tracks" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading tracks');
  });
});
