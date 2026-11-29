import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { UsagePanel } from './usage_panel';
import type { Api } from '../api';

const api = (usage: () => Promise<unknown>) => ({ usage } as unknown as Api);

describe('UsagePanel', () => {
  it('403 shows one line and no figure', async () => {
    render(<UsagePanel api={api(() => Promise.reject({ response: { status: 403 } }))} />);
    await waitFor(() => expect(screen.getByTestId('proxyAskUsageError')).toBeTruthy());
    expect(screen.getByText('Réservé aux admins')).toBeTruthy();
    expect(screen.queryByTestId('proxyAskUsage')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it('admin sees the figures', async () => {
    render(
      <UsagePanel
        api={api(() =>
          Promise.resolve({
            questions: [{ question: 'q1', count: 7 }],
            queries: { ran: 10, failed: 2, rate: 0.2 },
            tokens_by_team: [{ team: 'equipe-a', tokens: 123 }],
          })
        )}
      />
    );
    await waitFor(() => expect(screen.getByTestId('proxyAskUsage')).toBeTruthy());
    expect(screen.getByText('20.0 %')).toBeTruthy();
    expect(screen.getByText('equipe-a')).toBeTruthy();
  });
});
