import React from 'react';
import { Axis, BarSeries, Chart, DARK_THEME, LIGHT_THEME, LineSeries, Position, ScaleType, Settings } from '@elastic/charts';
import { useEuiTheme } from '@elastic/eui';
import type { Query } from '../state/types';

const NUMERIC = new Set(['long', 'integer', 'short', 'byte', 'double', 'float', 'half_float', 'scaled_float', 'unsigned_long']);
const DATES = new Set(['date', 'date_nanos']);

export type ChartSpec = {
  kind: 'bar' | 'line';
  xName: string;
  metrics: string[];
  // x is a category (bar) or epoch ms (line); m0, m1... are the metric values.
  data: Array<Record<string, number | string>>;
};

// STATS ... BY <one dimension> with at least one numeric metric. Anything else: no chart.
// The engine says whether the query aggregates; the column types say which is the dimension.
export function chartSpec(q: Query): ChartSpec | null {
  const cols = q.columns ?? [];
  const rows = q.values ?? [];
  if (!q.aggregates || rows.length === 0) return null;
  const dims = cols.map((c, i) => ({ c, i })).filter(({ c }) => !NUMERIC.has(c.type ?? ''));
  const metrics = cols.map((c, i) => ({ c, i })).filter(({ c }) => NUMERIC.has(c.type ?? ''));
  if (dims.length !== 1 || metrics.length === 0) return null;
  const kind = DATES.has(dims[0].c.type ?? '') ? 'line' : 'bar';
  return {
    kind,
    xName: dims[0].c.name,
    metrics: metrics.map(({ c }) => c.name),
    data: rows.map((r) => ({
      x: kind === 'line' ? new Date(String(r[dims[0].i])).getTime() : String(r[dims[0].i] ?? ''),
      ...Object.fromEntries(metrics.map(({ i }, k) => [`m${k}`, Number(r[i])])),
    })),
  };
}

export const QueryChart: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { colorMode } = useEuiTheme();
  const keys = spec.metrics.map((_, k) => `m${k}`);
  const common = {
    id: 'proxyAskSeries',
    xAccessor: 'x',
    yAccessors: keys,
    data: spec.data,
    yScaleType: ScaleType.Linear,
    seriesNameFn: (s: { yAccessor: unknown }) => spec.metrics[keys.indexOf(String(s.yAccessor))],
  };
  return (
    <div data-test-subj="proxyAskChart" data-kind={spec.kind} role="img" aria-label={`${spec.metrics.join(', ')} / ${spec.xName}`}>
      <Chart size={{ height: 200 }}>
        <Settings baseTheme={colorMode === 'DARK' ? DARK_THEME : LIGHT_THEME} showLegend={keys.length > 1} legendPosition={Position.Bottom} />
        <Axis id="x" position={Position.Bottom} title={spec.xName} />
        <Axis id="y" position={Position.Left} />
        {spec.kind === 'bar' ? (
          <BarSeries {...common} xScaleType={ScaleType.Ordinal} />
        ) : (
          <LineSeries {...common} xScaleType={ScaleType.Time} />
        )}
      </Chart>
    </div>
  );
};
