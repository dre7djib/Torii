import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryBlock } from './query_block';
import { chartSpec } from './query_chart';

// The chart itself is @elastic/charts' job (canvas); what matters here is whether one is drawn.
jest.mock('@elastic/charts', () => {
  const stub = () => null;
  return {
    Chart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Settings: stub,
    Axis: stub,
    BarSeries: stub,
    LineSeries: stub,
    Position: { Bottom: 'bottom', Left: 'left' },
    ScaleType: { Ordinal: 'ordinal', Linear: 'linear', Time: 'time' },
    LIGHT_THEME: {},
    DARK_THEME: {},
  };
});

const byHost = {
  esql: 'FROM a | STATS c = COUNT(*) BY host',
  aggregates: true,
  columns: [
    { name: 'c', type: 'long' },
    { name: 'host', type: 'keyword' },
  ],
  values: [
    [3, 'h1'],
    [1, 'h2'],
  ],
};

describe('chartSpec', () => {
  it('one keyword dimension: bars', () => {
    const s = chartSpec(byHost)!;
    expect(s.kind).toBe('bar');
    expect(s.xName).toBe('host');
    expect(s.data).toEqual([
      { x: 'h1', m0: 3 },
      { x: 'h2', m0: 1 },
    ]);
  });

  it('a date dimension: line, x in epoch ms', () => {
    const s = chartSpec({
      esql: 'FROM a | STATS c = COUNT(*) BY d = BUCKET(@timestamp, 1 hour)',
      aggregates: true,
      columns: [
        { name: 'c', type: 'long' },
        { name: 'd', type: 'date' },
      ],
      values: [[2, '2026-01-01T00:00:00.000Z']],
    })!;
    expect(s.kind).toBe('line');
    expect(s.data[0].x).toBe(Date.parse('2026-01-01T00:00:00.000Z'));
  });

  it.each([
    ['not an aggregate', { ...byHost, aggregates: false }],
    ['no rows', { ...byHost, values: [] }],
    ['no dimension', { ...byHost, columns: [{ name: 'c', type: 'long' }], values: [[3]] }],
    [
      'two dimensions',
      {
        ...byHost,
        columns: [
          { name: 'c', type: 'long' },
          { name: 'host', type: 'keyword' },
          { name: 'ip', type: 'ip' },
        ],
        values: [[3, 'h1', '1.1.1.1']],
      },
    ],
    ['no numeric metric', { ...byHost, columns: [{ name: 'host', type: 'keyword' }], values: [['h1']] }],
  ])('no chart: %s', (_name, q) => {
    expect(chartSpec(q)).toBeNull();
  });
});

describe('QueryBlock', () => {
  it('draws the chart above the table for an aggregate', () => {
    render(<QueryBlock query={byHost} index={0} />);
    expect(screen.getByTestId('proxyAskChart').getAttribute('data-kind')).toBe('bar');
  });

  it('draws no chart for raw rows', () => {
    render(<QueryBlock query={{ ...byHost, aggregates: false }} index={0} />);
    expect(screen.queryByTestId('proxyAskChart')).toBeNull();
  });

  it('Discover gets the time range, and a visualization label for an aggregate', () => {
    const discoverHref = jest.fn(() => '#d');
    render(<QueryBlock query={byHost} index={0} discoverHref={discoverHref} range={{ from: 'now-1h', to: 'now' }} />);
    expect(discoverHref).toHaveBeenCalledWith(byHost.esql, { from: 'now-1h', to: 'now' });
    expect(screen.getByTestId('proxyAskDiscover').textContent).toContain('visualization');
  });

  it('no Edit button without a way to run the query', () => {
    render(<QueryBlock query={byHost} index={0} />);
    expect(screen.queryByTestId('proxyAskQueryEdit')).toBeNull();
  });

  it('edit, run: the result replaces the table and is marked manual', async () => {
    const onRun = jest.fn().mockResolvedValue({
      esql: 'FROM a | LIMIT 1',
      columns: [{ name: 'host', type: 'keyword' }],
      values: [['zzz']],
    });
    render(<QueryBlock query={byHost} index={0} onRun={onRun} />);
    fireEvent.click(screen.getByTestId('proxyAskQueryEdit'));
    fireEvent.change(screen.getByTestId('proxyAskQueryEditor'), { target: { value: 'FROM a | LIMIT 1' } });
    fireEvent.click(screen.getByTestId('proxyAskQueryRun'));
    await waitFor(() => expect(screen.getByTestId('proxyAskManual')).toBeTruthy());
    expect(onRun).toHaveBeenCalledWith('FROM a | LIMIT 1');
    expect(screen.getByText('zzz')).toBeTruthy();
    expect(screen.queryByTestId('proxyAskChart')).toBeNull();
  });

  it('cancel drops the draft and keeps the original', () => {
    const onRun = jest.fn();
    render(<QueryBlock query={byHost} index={0} onRun={onRun} />);
    fireEvent.click(screen.getByTestId('proxyAskQueryEdit'));
    fireEvent.change(screen.getByTestId('proxyAskQueryEditor'), { target: { value: 'other' } });
    fireEvent.click(screen.getByTestId('proxyAskQueryCancel'));
    expect(onRun).not.toHaveBeenCalled();
    expect(screen.queryByTestId('proxyAskManual')).toBeNull();
    fireEvent.click(screen.getByTestId('proxyAskQueryEdit'));
    expect((screen.getByTestId('proxyAskQueryEditor') as HTMLTextAreaElement).value).toBe(byHost.esql);
  });

  it('a refused run shows the ACL error and keeps the editor open', async () => {
    const onRun = jest.fn().mockRejectedValue({ body: { message: 'denied', attributes: { code: 'acl_denied' } } });
    render(<QueryBlock query={byHost} index={0} onRun={onRun} />);
    fireEvent.click(screen.getByTestId('proxyAskQueryEdit'));
    fireEvent.click(screen.getByTestId('proxyAskQueryRun'));
    await waitFor(() => expect(screen.getByTestId('proxyAskError').getAttribute('data-error-code')).toBe('acl_denied'));
    expect(screen.getByTestId('proxyAskQueryEditor')).toBeTruthy();
    expect(screen.queryByTestId('proxyAskRetry')).toBeNull();
  });
});
