import React, { useEffect, useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiBasicTable,
  EuiButton,
  EuiCallOut,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingSpinner,
  EuiPanel,
  EuiSpacer,
  EuiStat,
  EuiTitle,
} from '@elastic/eui';
import type { Api } from '../api';
import type { Usage } from '../state/types';

// Admin usage: frequent questions, failed-query rate, tokens per team.
// The proxy answers 403 without any figure to a non-admin: show one line, no number.
export const UsagePanel: React.FC<{ api: Api }> = ({ api }) => {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<{ forbidden: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    api
      .usage()
      .then(setUsage)
      .catch((err: { response?: { status?: number }; body?: { statusCode?: number } }) =>
        setError({ forbidden: (err.response?.status ?? err.body?.statusCode) === 403 })
      );
  }, [api, attempt]);

  if (error) {
    return (
      <EuiCallOut
        color={error.forbidden ? 'warning' : 'danger'}
        iconType={error.forbidden ? 'lock' : 'warning'}
        data-test-subj="proxyAskUsageError"
        title={
          error.forbidden
            ? i18n.translate('proxyAsk.usage.forbidden', { defaultMessage: 'Admins only' })
            : i18n.translate('proxyAsk.usage.unavailable', { defaultMessage: 'Usage unavailable' })
        }
      >
        {!error.forbidden && (
          <EuiButton size="s" color="danger" iconType="refresh" onClick={() => setAttempt((n) => n + 1)}>
            {i18n.translate('proxyAsk.usage.retry', { defaultMessage: 'Retry' })}
          </EuiButton>
        )}
      </EuiCallOut>
    );
  }
  if (!usage) return <EuiLoadingSpinner size="l" />;

  const stat = (title: string | number, description: string, color?: 'danger') => (
    <EuiFlexItem>
      <EuiPanel hasBorder>
        <EuiStat title={title} description={description} titleColor={color} />
      </EuiPanel>
    </EuiFlexItem>
  );
  return (
    <div data-test-subj="proxyAskUsage">
      <EuiFlexGroup>
        {stat(usage.queries.ran, i18n.translate('proxyAsk.usage.ran', { defaultMessage: 'Queries executed' }))}
        {stat(usage.queries.failed, i18n.translate('proxyAsk.usage.failed', { defaultMessage: 'Queries failed' }), 'danger')}
        {stat(
          `${(usage.queries.rate * 100).toFixed(1)} %`,
          i18n.translate('proxyAsk.usage.rate', { defaultMessage: 'Failure rate' })
        )}
      </EuiFlexGroup>
      <EuiSpacer size="l" />
      <EuiTitle size="s">
        <h2>{i18n.translate('proxyAsk.usage.questions', { defaultMessage: 'Frequent questions' })}</h2>
      </EuiTitle>
      <EuiSpacer size="s" />
      <EuiBasicTable
        items={usage.questions}
        columns={[
          { field: 'question', name: i18n.translate('proxyAsk.usage.question', { defaultMessage: 'Question' }) },
          { field: 'count', name: i18n.translate('proxyAsk.usage.count', { defaultMessage: 'Count' }), width: '100px' },
        ]}
      />
      <EuiSpacer size="l" />
      <EuiTitle size="s">
        <h2>{i18n.translate('proxyAsk.usage.tokens', { defaultMessage: 'Tokens per team' })}</h2>
      </EuiTitle>
      <EuiSpacer size="s" />
      <EuiBasicTable
        items={usage.tokens_by_team}
        columns={[
          { field: 'team', name: i18n.translate('proxyAsk.usage.team', { defaultMessage: 'Team' }) },
          { field: 'tokens', name: i18n.translate('proxyAsk.usage.tokenCount', { defaultMessage: 'Tokens' }), width: '120px' },
        ]}
      />
    </div>
  );
};
