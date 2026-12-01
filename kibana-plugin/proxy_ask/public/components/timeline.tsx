import React from 'react';
import { i18n } from '@kbn/i18n';
import { EuiFlexGroup, EuiFlexItem, EuiIcon, EuiLoadingSpinner, EuiText } from '@elastic/eui';
import type { Step } from '../state/types';

export type TimelineState = 'pending' | 'running' | 'done' | 'failed';
export type TimelineItem = { key: 'schema' | 'query' | 'exec' | 'answer'; label: string; state: TimelineState };


// Schema -> Query -> Execution -> Answer, from the SSE events. Query and Execution only exist
// once the model has asked for a query; the schema read is over when the first event arrives.
export function buildTimeline(p: {
  steps: Step[];
  loading: boolean;
  hasContent: boolean;
  error?: string;
  errorCode?: string;
}): TimelineItem[] {
  const runs = p.steps.filter((s) => s.esql);
  const lastRun = runs[runs.length - 1];
  const started = p.steps.length > 0 || p.hasContent || !p.loading;
  const items: TimelineItem[] = [
    {
      key: 'schema',
      label: i18n.translate('proxyAsk.timeline.schema', { defaultMessage: 'Reading schema' }),
      state: p.errorCode === 'unavailable' ? 'failed' : started ? 'done' : 'running',
    },
  ];
  if (lastRun) {
    items.push(
      { key: 'query', label: i18n.translate('proxyAsk.timeline.query', { defaultMessage: 'Query generated' }), state: 'done' },
      {
        key: 'exec',
        label: i18n.translate('proxyAsk.timeline.exec', { defaultMessage: 'Execution' }),
        state: lastRun.state === 'running' ? 'running' : lastRun.state === 'failed' ? 'failed' : 'done',
      }
    );
  }
  items.push({
    key: 'answer',
    label: i18n.translate('proxyAsk.timeline.answer', { defaultMessage: 'Answer' }),
    state: p.error ? 'failed' : p.loading ? (p.hasContent ? 'running' : 'pending') : 'done',
  });
  return items;
}

const Icon: React.FC<{ state: TimelineState }> = ({ state }) =>
  state === 'running' ? (
    <EuiLoadingSpinner size="s" />
  ) : state === 'done' ? (
    <EuiIcon type="check" color="success" size="s" aria-hidden="true" />
  ) : state === 'failed' ? (
    <EuiIcon type="cross" color="danger" size="s" aria-hidden="true" />
  ) : (
    <EuiIcon type="dot" color="subdued" size="s" aria-hidden="true" />
  );

const STATE_TEXT: Record<TimelineState, string> = {
  pending: i18n.translate('proxyAsk.timeline.pending', { defaultMessage: 'pending' }),
  running: i18n.translate('proxyAsk.timeline.running', { defaultMessage: 'in progress' }),
  done: i18n.translate('proxyAsk.timeline.done', { defaultMessage: 'done' }),
  failed: i18n.translate('proxyAsk.timeline.failed', { defaultMessage: 'failed' }),
};

export const Timeline: React.FC<{ items: TimelineItem[] }> = ({ items }) => (
  <ol
    style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
    data-test-subj="proxyAskTimeline"
  >
    {items.map((it, i) => (
      <React.Fragment key={it.key}>
        <li data-test-subj={`proxyAskStep-${it.key}`} data-state={it.state}>
          <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
            <EuiFlexItem grow={false}>
              <Icon state={it.state} />
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiText size="xs" color={it.state === 'failed' ? 'danger' : it.state === 'pending' ? 'subdued' : 'default'}>
                {it.label}
                {/* The icon alone is not a status for a screen reader. */}
                <span className="euiScreenReaderOnly"> ({STATE_TEXT[it.state]})</span>
              </EuiText>
            </EuiFlexItem>
          </EuiFlexGroup>
        </li>
        {i < items.length - 1 && <EuiIcon type="arrowRight" color="subdued" size="s" aria-hidden="true" />}
      </React.Fragment>
    ))}
  </ol>
);
