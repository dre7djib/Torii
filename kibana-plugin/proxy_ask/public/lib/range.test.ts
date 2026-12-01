import { deducedFilter, describeRange } from './range';

const q = (esql: string) => ({ esql });

it('reads the @timestamp filter of the query', () => {
  expect(deducedFilter('FROM a | WHERE @timestamp >= NOW() - 1 day | STATS c = COUNT(*)')).toBe(
    '@timestamp >= NOW() - 1 day'
  );
  expect(deducedFilter('FROM a | WHERE host == "x"')).toBeUndefined();
});

it('prefers the picker range, then the query, then all data', () => {
  const base = { role: 'assistant' as const, content: 'x' };
  expect(describeRange({ ...base, queries: [q('FROM a')], range: { from: 'now-15m', to: 'now' } })).toBe('now-15m → now');
  expect(describeRange({ ...base, queries: [q('FROM a | WHERE @timestamp > NOW() - 1 hour')] })).toBe(
    '@timestamp > NOW() - 1 hour'
  );
  expect(describeRange({ ...base, queries: [q('FROM a')] })).toBe('all data');
});

it('says nothing when no query ran', () => {
  expect(describeRange({ role: 'assistant', content: 'x' })).toBeUndefined();
});
