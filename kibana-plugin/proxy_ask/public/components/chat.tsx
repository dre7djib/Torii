import React, { useEffect, useRef, useState } from 'react';
import { i18n } from '@kbn/i18n';
import { EuiButton, EuiCallOut, EuiCard, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import type { Api } from '../api';
import type { DiscoverHref } from '../application';
import { useChat } from '../state/use_chat';
import type { Thread } from '../state/types';
import { ScopeBadge } from './scope_badge';
import { Composer } from './composer';
import { Message } from './message';
import { TextModal } from './text_modal';
import { TimeRangeBar } from './time_range_bar';
import { ThreadList } from './thread_list';

const COLUMN = { width: '100%', maxWidth: 820, margin: '0 auto' } as const;

const SHELL_CSS = `
.proxyAskShell {
  flex: 1;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 12px;
}
@media (max-width: 768px) {
  .proxyAskShell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 9rem) minmax(0, 1fr);
  }
}
/* Collapsed query blocks stay in the layout and inflate the scroll height. */
.proxyAskShell .euiAccordion__childWrapper {
  overflow: hidden;
}
`;

const SUGGESTIONS = [
  i18n.translate('proxyAsk.chat.suggestion.fields', { defaultMessage: 'Which fields can I query?' }),
  i18n.translate('proxyAsk.chat.suggestion.total', { defaultMessage: 'How many logs in total?' }),
  i18n.translate('proxyAsk.chat.suggestion.errors', { defaultMessage: 'How many 500 errors?' }),
  i18n.translate('proxyAsk.chat.suggestion.host', { defaultMessage: 'Which host has the most logs?' }),
];

export const Chat: React.FC<{ api: Api; discoverHref?: DiscoverHref }> = ({ api, discoverHref }) => {
  const chat = useChat(api);
  const [editing, setEditing] = useState<{ thread: Thread; at: number } | null>(null);
  const active = chat.threads.find((t) => t.id === chat.activeId);
  const messages = active?.messages ?? [];
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the latest message in view. scrollHeight includes collapsed query tables, which sit past the message.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const panels = el.querySelectorAll('.euiPanel');
    const last = panels[panels.length - 1] as HTMLElement | undefined;
    if (!last) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    const delta = last.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
    el.scrollTop += delta;
  }, [messages]);

  // The scope badge answers "why is it empty?": the ACL error links to it.
  const focusScope = () => document.querySelector<HTMLElement>('[data-test-subj="proxyAskScope"]')?.focus();

  const composer = <Composer asking={chat.asking} onSend={(t) => chat.send(t)} onStop={chat.stop} />;
  const error = chat.pageError && (
    <>
      <EuiCallOut color="danger" title={chat.pageError}>
        {chat.activeId && (
          <EuiButton size="s" color="danger" iconType="refresh" onClick={() => chat.open(chat.activeId)}>
            {i18n.translate('proxyAsk.chat.retry', { defaultMessage: 'Retry' })}
          </EuiButton>
        )}
      </EuiCallOut>
      <EuiSpacer size="s" />
    </>
  );

  return (
    <>
      <style>{SHELL_CSS}</style>
      <div className="proxyAskShell">
      <div style={{ minHeight: 0, overflowY: 'auto' }}>
        <ThreadList
          threads={chat.threads}
          activeId={chat.activeId}
          asking={chat.asking}
          onOpen={chat.open}
          onNew={chat.newChat}
          onRename={chat.rename}
          onDelete={chat.remove}
        />
      </div>
      <div style={{ minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ ...COLUMN, flexShrink: 0, paddingBottom: 8 }}>
          <TimeRangeBar range={chat.range} onChange={chat.setRange} disabled={chat.asking} />
        </div>
        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', minHeight: 0, paddingRight: 8 }}>
          {messages.length === 0 ? (
            <div style={{ ...COLUMN, minHeight: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <EuiTitle size="s">
                <h2 style={{ textAlign: 'center' }} data-test-subj="proxyAskWelcome">
                  {i18n.translate('proxyAsk.chat.welcomeTitle', { defaultMessage: 'Hello, welcome!' })}
                </h2>
              </EuiTitle>
              <EuiSpacer size="xs" />
              <EuiText size="s" textAlign="center" color="subdued">
                <p>
                  {i18n.translate('proxyAsk.chat.welcomeBody', {
                    defaultMessage: 'Ask a question about your data, I will take care of the rest.',
                  })}
                </p>
              </EuiText>
              <EuiSpacer size="m" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                {SUGGESTIONS.map((q) => (
                  <EuiCard
                    key={q}
                    layout="horizontal"
                    display="subdued"
                    paddingSize="s"
                    titleSize="xs"
                    titleElement="span"
                    title={q}
                    description=""
                    isDisabled={chat.asking}
                    onClick={() => chat.send(q)}
                    data-test-subj="proxyAskSuggestion"
                  />
                ))}
              </div>
            </div>
          ) : (
            <div style={COLUMN}>
              {messages.map((m, i) => (
                <React.Fragment key={i}>
                  <Message
                    message={m}
                    loading={chat.asking && i === messages.length - 1 && m.role === 'assistant'}
                    onEdit={m.role === 'user' && !chat.asking ? () => setEditing({ thread: active!, at: i }) : undefined}
                    // Resent as a new question: a failed turn is not always stored, so an edit could 400.
                    onRetry={
                      m.error && !chat.asking && messages[i - 1]?.role === 'user'
                        ? () => chat.send(messages[i - 1].content)
                        : undefined
                    }
                    discoverHref={discoverHref}
                    onNewChat={chat.asking ? undefined : chat.newChat}
                    onShowScope={focusScope}
                    onRunQuery={(esql, r) => api.runQuery(esql, r)}
                  />
                  <EuiSpacer size="m" />
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        {/* Outside the scroller so the question field stays on screen. */}
        <div style={{ ...COLUMN, flexShrink: 0, paddingTop: 8 }}>
          {error}
          <ScopeBadge api={api} />
          <EuiSpacer size="xs" />
          {composer}
        </div>
      </div>
      </div>
      {editing && (
        <TextModal
          multiline
          title={i18n.translate('proxyAsk.chat.editTitle', { defaultMessage: 'Edit question' })}
          label={i18n.translate('proxyAsk.chat.editLabel', { defaultMessage: 'Question' })}
          initial={editing.thread.messages[editing.at].content}
          onCancel={() => setEditing(null)}
          onSave={(text) => {
            const { thread, at } = editing;
            const rank = thread.messages.slice(0, at).filter((m) => m.role === 'user').length;
            setEditing(null);
            chat.send(text, { rank, at, thread });
          }}
        />
      )}
    </>
  );
};
