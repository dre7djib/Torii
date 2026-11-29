import React from 'react';
import { i18n } from '@kbn/i18n';
import { EuiAccordion, EuiBasicTable, EuiButtonEmpty, EuiCallOut, EuiCodeBlock, EuiSpacer } from '@elastic/eui';
import type { Query } from '../state/types';
import { downloadCsv } from '../lib/csv';

// One generated ES|QL query: code, error, result table, CSV download.
export const QueryBlock: React.FC<{ query: Query; index: number }> = ({ query, index }) => {
  const columns = (query.columns ?? []).map((c, i) => ({
    field: String(i),
    name: c.name,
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
      {columns.length > 0 && (
        <>
          <EuiSpacer size="s" />
          <EuiButtonEmpty size="s" iconType="download" onClick={() => downloadCsv(query)}>
            {i18n.translate('proxyAsk.query.csv', { defaultMessage: 'Download CSV' })}
          </EuiButtonEmpty>
          <EuiBasicTable tableLayout="auto" items={items} columns={columns} />
        </>
      )}
    </EuiAccordion>
  );
};
