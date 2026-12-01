import { i18n } from '@kbn/i18n';
import type { Message } from '../state/types';

const MAX = 120;

// shortcut: text match on "WHERE ... @timestamp ..."; a time filter written some other way reads as "all data".
export function deducedFilter(esql: string): string | undefined {
  for (const m of esql.matchAll(/\bWHERE\b([^|]*)/gi)) {
    if (m[1].includes('@timestamp')) {
      const clause = m[1].trim();
      return clause.length > MAX ? `${clause.slice(0, MAX)}…` : clause;
    }
  }
  return undefined;
}

// The window an answer actually used: the picker's (enforced by the proxy), else the queries' own
// @timestamp filter, else everything. Undefined when no query ran: a range means nothing then.
export function describeRange(m: Message): string | undefined {
  const queries = m.queries ?? [];
  if (m.role !== 'assistant' || queries.length === 0) return undefined;
  if (m.range) return `${m.range.from} → ${m.range.to}`;
  const filters = queries.map((q) => deducedFilter(q.esql)).filter(Boolean);
  return filters.length
    ? Array.from(new Set(filters)).join(' · ')
    : i18n.translate('proxyAsk.range.all', { defaultMessage: 'all data' });
}
