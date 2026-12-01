import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { ScopeBadge } from './scope_badge';
import type { Api } from '../api';

const apiWith = (me: () => Promise<unknown>) => ({ me } as unknown as Api);

it('shows the index of a single team', async () => {
  render(<ScopeBadge api={apiWith(async () => ({ teams: ['equipe-a'], indices: ['equipe-a-*'] }))} />);
  expect((await screen.findByTestId('proxyAskScope')).textContent).toContain('equipe-a-*');
});

it('shows both teams for a multi-team user', async () => {
  render(
    <ScopeBadge
      api={apiWith(async () => ({ teams: ['equipe-a', 'equipe-b'], indices: ['equipe-a-*', 'equipe-b-*'] }))}
    />
  );
  const text = (await screen.findByTestId('proxyAskScope')).textContent;
  expect(text).toContain('equipe-a-*');
  expect(text).toContain('equipe-b-*');
});

it('shows nothing when the call fails', async () => {
  const me = jest.fn().mockRejectedValue(new Error('boom'));
  render(<ScopeBadge api={apiWith(me)} />);
  await waitFor(() => expect(me).toHaveBeenCalled());
  expect(screen.queryByTestId('proxyAskScope')).toBeNull();
});
