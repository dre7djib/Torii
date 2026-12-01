import React from 'react';
import { i18n } from '@kbn/i18n';
import { EuiAccordion, EuiButton, EuiCallOut, EuiCode, EuiLink, EuiSpacer } from '@elastic/eui';

type Action = 'retry' | 'editQuery' | 'newChat';
type Spec = { color: 'warning' | 'danger'; icon: string; title: string; action?: Action };


const GEAR = 'gear';
// One row per engine error code (internal/ask). Unknown `budget_*` codes fall back to BUDGET.
const SPECS: Record<string, Spec> = {
  acl_denied: { color: 'warning', icon: 'lock', title: i18n.translate('proxyAsk.error.aclDenied', { defaultMessage: 'Outside your scope' }) },
  esql_error: { color: 'danger', icon: 'error', title: i18n.translate('proxyAsk.error.esqlError', { defaultMessage: 'The query failed' }), action: 'editQuery' },
  timeout: { color: 'danger', icon: 'clock', title: i18n.translate('proxyAsk.error.timeout', { defaultMessage: 'The answer took too long' }), action: 'retry' },
  llm_unavailable: { color: 'danger', icon: 'alert', title: i18n.translate('proxyAsk.error.llm', { defaultMessage: 'The assistant is unavailable' }), action: 'retry' },
  unavailable: { color: 'danger', icon: 'alert', title: i18n.translate('proxyAsk.error.unavailable', { defaultMessage: 'Your data could not be read' }), action: 'retry' },
  budget_tool_calls_turn: { color: 'warning', icon: GEAR, title: i18n.translate('proxyAsk.error.budgetToolsTurn', { defaultMessage: 'Too many steps for one question. Try a narrower question.' }) },
  budget_tool_calls_conversation: {
    color: 'warning',
    icon: GEAR,
    title: i18n.translate('proxyAsk.error.budgetToolsConv', { defaultMessage: 'This conversation has reached its step limit.' }),
    action: 'newChat',
  },
  budget_tokens_turn: { color: 'warning', icon: GEAR, title: i18n.translate('proxyAsk.error.budgetTokensTurn', { defaultMessage: 'This question used up its size budget. Try a narrower question.' }) },
  budget_tokens_conversation: {
    color: 'warning',
    icon: GEAR,
    title: i18n.translate('proxyAsk.error.budgetTokensConv', { defaultMessage: 'This conversation has reached its size limit.' }),
    action: 'newChat',
  },
  budget_documents_turn: {
    color: 'warning',
    icon: GEAR,
    title: i18n.translate('proxyAsk.error.budgetDocsTurn', { defaultMessage: 'This question would read too many documents. Ask for a total or a ranking instead.' }),
  },
  budget_documents_conversation: {
    color: 'warning',
    icon: GEAR,
    title: i18n.translate('proxyAsk.error.budgetDocsConv', { defaultMessage: 'This conversation has read its maximum number of documents.' }),
    action: 'newChat',
  },
  budget_aggregate_first: {
    color: 'warning',
    icon: GEAR,
    title: i18n.translate('proxyAsk.error.budgetAggregate', { defaultMessage: 'Data must be summarised first (STATS) before reading rows. Ask for a total or a ranking.' }),
  },
  budget_limit_required: { color: 'warning', icon: GEAR, title: i18n.translate('proxyAsk.error.budgetLimit', { defaultMessage: 'Reading rows needs a limit. Ask for the top N rows.' }) },
};
const BUDGET: Spec = { color: 'warning', icon: GEAR, title: i18n.translate('proxyAsk.error.budget', { defaultMessage: 'This question hit a usage limit.' }) };

// No code (older proxy, network failure): the raw text is the title, as before.
export function specFor(code: string | undefined, message: string): Spec {
  if (code && SPECS[code]) return SPECS[code];
  if (code?.startsWith('budget_')) return BUDGET;
  return { color: 'danger', icon: 'error', title: message, action: 'retry' };
}

export const ErrorCallout: React.FC<{
  message: string;
  code?: string;
  onRetry?: () => void;
  onEditQuery?: () => void;
  onNewChat?: () => void;
  onShowScope?: () => void;
}> = ({ message, code, onRetry, onEditQuery, onNewChat, onShowScope }) => {
  const spec = specFor(code, message);
  const action = spec.action;
  const handler = action && { retry: onRetry, editQuery: onEditQuery, newChat: onNewChat }[action];
  const button = action && {
    retry: { label: i18n.translate('proxyAsk.message.retry', { defaultMessage: 'Retry' }), icon: 'refresh', id: 'proxyAskRetry' },
    editQuery: { label: i18n.translate('proxyAsk.error.editQuery', { defaultMessage: 'Edit the query' }), icon: 'pencil', id: 'proxyAskEditQuery' },
    newChat: { label: i18n.translate('proxyAsk.error.newChat', { defaultMessage: 'New conversation' }), icon: 'plus', id: 'proxyAskNewConversation' },
  }[action];
  return (
    <EuiCallOut color={spec.color} iconType={spec.icon} size="s" title={spec.title} data-test-subj="proxyAskError" data-error-code={code ?? ''} data-color={spec.color}>
      {code === 'acl_denied' && onShowScope && (
        <EuiLink onClick={onShowScope} data-test-subj="proxyAskShowScope">
          {i18n.translate('proxyAsk.error.showScope', { defaultMessage: 'See which indices you can query' })}
        </EuiLink>
      )}
      {handler && button && (
        <EuiButton size="s" color={spec.color} iconType={button.icon} onClick={handler} data-test-subj={button.id}>
          {button.label}
        </EuiButton>
      )}
      {/* The proxy's own text, for whoever debugs. */}
      {spec.title !== message && (
        <>
          <EuiSpacer size="s" />
          <EuiAccordion id="proxyAskErrorDetails" buttonContent={i18n.translate('proxyAsk.error.details', { defaultMessage: 'Details' })} paddingSize="xs" data-test-subj="proxyAskErrorDetails">
            <EuiCode>{message}</EuiCode>
          </EuiAccordion>
        </>
      )}
    </EuiCallOut>
  );
};
