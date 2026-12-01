import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiCopy,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingElastic,
  EuiMarkdownFormat,
  EuiPanel,
  EuiSpacer,
  EuiText,
} from '@elastic/eui';
import type { Message as Msg, Query, TimeRange } from '../state/types';
import type { DiscoverHref } from '../application';
import { describeRange } from '../lib/range';
import { ErrorCallout } from './error_callout';
import { QueryBlock } from './query_block';
import { buildTimeline, Timeline } from './timeline';

export const Message: React.FC<{
  message: Msg;
  onEdit?: () => void;
  onRetry?: () => void;
  loading?: boolean;
  discoverHref?: DiscoverHref;
  onNewChat?: () => void;
  onShowScope?: () => void;
  onRunQuery?: (esql: string, range?: TimeRange) => Promise<Query>;
}> = ({ message: m, onEdit, onRetry, loading, discoverHref, onNewChat, onShowScope, onRunQuery }) => {
  // esql_error: the failed query has no result block of its own, so "Edit the query" opens one.
  const [editFailed, setEditFailed] = useState(false);
  const rangeText = loading ? undefined : describeRange(m);
  const run = onRunQuery && ((esql: string) => onRunQuery(esql, m.range));
  return (
  <EuiPanel hasShadow={false} hasBorder color={m.role === 'user' ? 'subdued' : 'plain'} paddingSize="m">
    {/* Header row: author on the left, actions on the right. */}
    <EuiFlexGroup gutterSize="s" alignItems="center" justifyContent="spaceBetween" responsive={false}>
      <EuiFlexItem grow={false}>
        <EuiText size="xs">
          <strong>
            {m.role === 'user'
              ? i18n.translate('proxyAsk.message.you', { defaultMessage: 'You' })
              : i18n.translate('proxyAsk.message.assistant', { defaultMessage: 'Assistant' })}
          </strong>
        </EuiText>
      </EuiFlexItem>
      {onEdit && (
        <EuiFlexItem grow={false}>
          <EuiButtonEmpty size="xs" iconType="pencil" flush="right" onClick={onEdit} data-test-subj="proxyAskEdit">
            {i18n.translate('proxyAsk.message.edit', { defaultMessage: 'Edit' })}
          </EuiButtonEmpty>
        </EuiFlexItem>
      )}
      {m.role === 'assistant' && m.content && !loading && (
        <EuiFlexItem grow={false}>
          <EuiCopy textToCopy={m.content}>
            {(copy) => (
              <EuiButtonIcon
                iconType="copy"
                size="xs"
                onClick={copy}
                aria-label={i18n.translate('proxyAsk.message.copy', { defaultMessage: 'Copy answer' })}
                data-test-subj="proxyAskCopy"
              />
            )}
          </EuiCopy>
        </EuiFlexItem>
      )}
    </EuiFlexGroup>
    <EuiSpacer size="s" />
    {/* aria-busy holds the screen-reader announcement until the stream ends, not once per token. */}
    <div aria-live={m.role === 'assistant' ? 'polite' : undefined} aria-busy={loading || undefined}>
      {loading && !m.content && (
        <div data-test-subj="proxyAskLoader" style={{ padding: '8px 0' }}>
          <EuiLoadingElastic size="l" />
        </div>
      )}
      {m.role === 'assistant' ? (
        <EuiMarkdownFormat textSize="s">{m.content}</EuiMarkdownFormat>
      ) : (
        <EuiText size="s">
          <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>
        </EuiText>
      )}
    </div>
    {m.role === 'assistant' && (loading || (m.steps ?? []).length > 0) && (
      <>
        <EuiSpacer size="s" />
        <Timeline
          items={buildTimeline({
            steps: m.steps ?? [],
            loading: !!loading,
            hasContent: !!m.content,
            error: m.error,
            errorCode: m.errorCode,
          })}
        />
      </>
    )}
    {rangeText && (
      <>
        <EuiSpacer size="s" />
        <EuiText size="xs" color="subdued" data-test-subj="proxyAskRange">
          {i18n.translate('proxyAsk.message.range', { defaultMessage: 'Time range: {range}', values: { range: rangeText } })}
        </EuiText>
      </>
    )}
    {(m.queries ?? []).map((q, j) => (
      <React.Fragment key={j}>
        <EuiSpacer size="s" />
        <QueryBlock query={q} index={j} discoverHref={discoverHref} range={m.range} onRun={run} />
      </React.Fragment>
    ))}
    {m.error && (
      <>
        <EuiSpacer size="s" />
        <ErrorCallout
          message={m.error}
          code={m.errorCode}
          onRetry={onRetry}
          onNewChat={onNewChat}
          onShowScope={onShowScope}
          onEditQuery={m.errorQuery && run ? () => setEditFailed(true) : undefined}
        />
      </>
    )}
    {editFailed && m.errorQuery && run && (
      <>
        <EuiSpacer size="s" />
        <QueryBlock
          query={{ esql: m.errorQuery }}
          index={(m.queries ?? []).length}
          discoverHref={discoverHref}
          range={m.range}
          onRun={run}
          startEditing
        />
      </>
    )}
  </EuiPanel>
  );
};
