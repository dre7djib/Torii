import React from 'react';
import { i18n } from '@kbn/i18n';
import { EuiButtonEmpty, EuiCallOut, EuiLoadingElastic, EuiMarkdownFormat, EuiPanel, EuiSpacer, EuiText } from '@elastic/eui';
import type { Message as Msg } from '../state/types';
import { QueryBlock } from './query_block';

export const Message: React.FC<{ message: Msg; onEdit?: () => void; loading?: boolean }> = ({
  message: m,
  onEdit,
  loading,
}) => (
  <EuiPanel hasShadow={false} hasBorder color={m.role === 'user' ? 'subdued' : 'plain'} paddingSize="m">
    <EuiText size="xs">
      <strong>
        {m.role === 'user'
          ? i18n.translate('proxyAsk.message.you', { defaultMessage: 'You' })
          : i18n.translate('proxyAsk.message.assistant', { defaultMessage: 'Assistant' })}
      </strong>
    </EuiText>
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
    {onEdit && (
      <EuiButtonEmpty size="xs" iconType="pencil" onClick={onEdit} data-test-subj="proxyAskEdit">
        {i18n.translate('proxyAsk.message.edit', { defaultMessage: 'Edit' })}
      </EuiButtonEmpty>
    )}
    {(m.steps ?? []).map((s, j) => (
      <EuiText key={j} size="xs" color="subdued">
        {s.esql ? `ES|QL: ${s.esql}` : `schema: ${s.index}`}
      </EuiText>
    ))}
    {(m.queries ?? []).map((q, j) => (
      <React.Fragment key={j}>
        <EuiSpacer size="s" />
        <QueryBlock query={q} index={j} />
      </React.Fragment>
    ))}
    {m.error && (
      <>
        <EuiSpacer size="s" />
        <EuiCallOut color="danger" size="s" title={m.error} />
      </>
    )}
  </EuiPanel>
);
