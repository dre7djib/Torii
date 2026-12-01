import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiAccordion,
  EuiBadge,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiCodeBlock,
  EuiFlexGroup,
  EuiFlexItem,
  EuiInMemoryTable,
  EuiLoadingSpinner,
  EuiSpacer,
  EuiTextArea,
} from '@elastic/eui';
import type { Query, TimeRange } from '../state/types';
import type { DiscoverHref } from '../application';
import { downloadCsv } from '../lib/csv';
import { errorInfo } from '../lib/errors';
import { chartSpec, QueryChart } from './query_chart';
import { ErrorCallout } from './error_callout';

// One generated ES|QL query: code (editable and re-runnable), error, chart, result table, CSV, Discover.
// `onRun` runs an edited query through the proxy; the result replaces this block's table.
export const QueryBlock: React.FC<{
  query: Query;
  index: number;
  discoverHref?: DiscoverHref;
  range?: TimeRange;
  onRun?: (esql: string) => Promise<Query>;
  // Open straight in the editor (a failed query has nothing else to show).
  startEditing?: boolean;
}> = ({ query: original, index, discoverHref, range, onRun, startEditing }) => {
  const [edited, setEdited] = useState<Query | null>(null);
  const [editing, setEditing] = useState(!!startEditing);
  const [draft, setDraft] = useState(original.esql);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<{ message: string; code?: string } | null>(null);
  const query = edited ?? original;

  const run = async () => {
    if (!onRun || !draft.trim()) return;
    setRunning(true);
    setFailure(null);
    try {
      const res = await onRun(draft);
      setEdited({ ...res, manual: true });
      setEditing(false);
    } catch (err) {
      setFailure(errorInfo(err));
    } finally {
      setRunning(false);
    }
  };

  const columns = (query.columns ?? []).map((c, i) => ({
    field: String(i),
    name: c.name,
    sortable: true,
    render: (v: unknown) => (v === null || v === undefined ? '' : String(v)),
  }));
  const items = (query.values ?? []).map((row) => Object.fromEntries(row.map((v, i) => [String(i), v])));
  const spec = chartSpec(query);
  return (
    <EuiAccordion
      id={`proxyAskQuery${index}`}
      buttonContent={i18n.translate('proxyAsk.query.title', {
        defaultMessage: 'Query {n}',
        values: { n: index + 1 },
      })}
      initialIsOpen={!!startEditing}
      paddingSize="s"
    >
      {editing ? (
        <>
          <EuiTextArea
            fullWidth
            rows={Math.min(10, Math.max(3, draft.split('\n').length))}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            style={{ fontFamily: 'var(--euiCodeFontFamily, monospace)' }}
            aria-label={i18n.translate('proxyAsk.query.editorLabel', { defaultMessage: 'ES|QL query' })}
            data-test-subj="proxyAskQueryEditor"
          />
          <EuiSpacer size="s" />
          <EuiFlexGroup gutterSize="s" responsive={false} alignItems="center">
            <EuiFlexItem grow={false}>
              <EuiButton size="s" fill iconType="play" onClick={run} isDisabled={running || !draft.trim()} data-test-subj="proxyAskQueryRun">
                {i18n.translate('proxyAsk.query.run', { defaultMessage: 'Run' })}
              </EuiButton>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty
                size="s"
                isDisabled={running}
                onClick={() => {
                  setEditing(false);
                  setFailure(null);
                  setDraft(query.esql);
                }}
                data-test-subj="proxyAskQueryCancel"
              >
                {i18n.translate('proxyAsk.query.cancel', { defaultMessage: 'Cancel' })}
              </EuiButtonEmpty>
            </EuiFlexItem>
            {running && (
              <EuiFlexItem grow={false}>
                <EuiLoadingSpinner size="m" />
              </EuiFlexItem>
            )}
          </EuiFlexGroup>
        </>
      ) : (
        <EuiCodeBlock language="esql" isCopyable paddingSize="s">
          {query.esql}
        </EuiCodeBlock>
      )}
      {query.manual && !editing && (
        <>
          <EuiSpacer size="xs" />
          <EuiBadge color="hollow" iconType="pencil" data-test-subj="proxyAskManual">
            {i18n.translate('proxyAsk.query.manual', { defaultMessage: 'Query edited manually' })}
          </EuiBadge>
        </>
      )}
      {failure && (
        <>
          <EuiSpacer size="s" />
          <ErrorCallout message={failure.message} code={failure.code} />
        </>
      )}
      {query.error && (
        <>
          <EuiSpacer size="s" />
          <EuiCallOut color="danger" size="s" title={query.error} />
        </>
      )}
      {(columns.length > 0 || discoverHref || (onRun && !editing)) && (
        <>
          <EuiSpacer size="s" />
          <EuiFlexGroup gutterSize="s" responsive={false} wrap>
            {onRun && !editing && (
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty
                  size="s"
                  iconType="pencil"
                  flush="left"
                  onClick={() => setEditing(true)}
                  data-test-subj="proxyAskQueryEdit"
                >
                  {i18n.translate('proxyAsk.query.edit', { defaultMessage: 'Edit' })}
                </EuiButtonEmpty>
              </EuiFlexItem>
            )}
            {columns.length > 0 && (
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty size="s" iconType="download" flush="left" onClick={() => downloadCsv(query)}>
                  {i18n.translate('proxyAsk.query.csv', { defaultMessage: 'Download CSV' })}
                </EuiButtonEmpty>
              </EuiFlexItem>
            )}
            {discoverHref && (
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty
                  size="s"
                  iconType="discoverApp"
                  href={discoverHref(query.esql, range)}
                  data-test-subj="proxyAskDiscover"
                >
                  {/* Discover charts an aggregating ES|QL query by itself. */}
                  {query.aggregates
                    ? i18n.translate('proxyAsk.query.discoverViz', { defaultMessage: 'Open as visualization in Discover' })
                    : i18n.translate('proxyAsk.query.discover', { defaultMessage: 'Open in Discover' })}
                </EuiButtonEmpty>
              </EuiFlexItem>
            )}
          </EuiFlexGroup>
        </>
      )}
      {spec && (
        <>
          <EuiSpacer size="s" />
          <QueryChart spec={spec} />
        </>
      )}
      {columns.length > 0 && (
        <>
          <EuiSpacer size="s" />
          <EuiInMemoryTable
            tableLayout="auto"
            items={items}
            columns={columns}
            pagination={{ initialPageSize: 10, pageSizeOptions: [10, 25, 50] }}
            sorting
            search={{ box: { incremental: true } }}
          />
        </>
      )}
    </EuiAccordion>
  );
};
