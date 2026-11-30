import React from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiAccordion,
  EuiButtonEmpty,
  EuiCallOut,
  EuiCodeBlock,
  EuiFlexGroup,
  EuiFlexItem,
  EuiInMemoryTable,
  EuiSpacer,
} from '@elastic/eui';
import type { Query } from '../state/types';
import type { DiscoverHref } from '../application';
import { downloadCsv } from '../lib/csv';

// One generated ES|QL query: code, error, result table, CSV download, open in Discover.
export const QueryBlock: React.FC<{ query: Query; index: number; discoverHref?: DiscoverHref }> = ({
  query,
  index,
  discoverHref,
}) => {
  const columns = (query.columns ?? []).map((c, i) => ({
    field: String(i),
    name: c.name,
    sortable: true,
    render: (v: unknown) => (v === null || v === undefined ? '' : String(v)),
  }));
  const items = (query.values ?? []).map((row) => Object.fromEntries(row.map((v, i) => [String(i), v])));
  return (
    <EuiAccordion
      id={`proxyAskQuery${index}`}
      buttonContent={i18n.translate('proxyAsk.query.title', {
        defaultMessage: 'Query {n}',
        values: { n: index + 1 },
      })}
      paddingSize="s"
    >
      <EuiCodeBlock language="esql" isCopyable paddingSize="s">
        {query.esql}
      </EuiCodeBlock>
      {query.error && (
        <>
          <EuiSpacer size="s" />
          <EuiCallOut color="danger" size="s" title={query.error} />
        </>
      )}
      {(columns.length > 0 || discoverHref) && (
        <>
          <EuiSpacer size="s" />
          <EuiFlexGroup gutterSize="s" responsive={false}>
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
                  href={discoverHref(query.esql)}
                  data-test-subj="proxyAskDiscover"
                >
                  {i18n.translate('proxyAsk.query.discover', { defaultMessage: 'Open in Discover' })}
                </EuiButtonEmpty>
              </EuiFlexItem>
            )}
          </EuiFlexGroup>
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
