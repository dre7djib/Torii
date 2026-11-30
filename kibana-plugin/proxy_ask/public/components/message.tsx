import React from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiCallOut,
  EuiCopy,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingElastic,
  EuiMarkdownFormat,
  EuiPanel,
  EuiSpacer,
  EuiText,
} from '@elastic/eui';
import type { Message as Msg } from '../state/types';
import type { DiscoverHref } from '../application';
import { QueryBlock } from './query_block';

export const Message: React.FC<{
  message: Msg;
  onEdit?: () => void;
  onRetry?: () => void;
  loading?: boolean;
  discoverHref?: DiscoverHref;
}> = ({ message: m, onEdit, onRetry, loading, discoverHref }) => (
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
    {(m.steps ?? []).length > 0 && <EuiSpacer size="s" />}
    {(m.steps ?? []).map((s, j) => (
      <EuiText key={j} size="xs" color="subdued">
        {s.esql ? `ES|QL: ${s.esql}` : `schema: ${s.index}`}
      </EuiText>
    ))}
    {(m.queries ?? []).map((q, j) => (
      <React.Fragment key={j}>
        <EuiSpacer size="s" />
        <QueryBlock query={q} index={j} discoverHref={discoverHref} />
      </React.Fragment>
    ))}
    {m.error && (
      <>
        <EuiSpacer size="s" />
        <EuiCallOut color="danger" size="s" title={m.error}>
          {onRetry && (
            <EuiButton size="s" color="danger" iconType="refresh" onClick={onRetry} data-test-subj="proxyAskRetry">
              {i18n.translate('proxyAsk.message.retry', { defaultMessage: 'Retry' })}
            </EuiButton>
          )}
        </EuiCallOut>
      </>
    )}
  </EuiPanel>
);
