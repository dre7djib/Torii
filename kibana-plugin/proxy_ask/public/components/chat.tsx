import React, { useEffect, useRef, useState } from 'react';
import { i18n } from '@kbn/i18n';
import { EuiCallOut, EuiFlexGroup, EuiFlexItem, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import type { Api } from '../api';
import { useChat } from '../state/use_chat';
import type { Thread } from '../state/types';
import { Composer } from './composer';
import { Message } from './message';
import { TextModal } from './text_modal';
import { ThreadList } from './thread_list';

const COLUMN = { width: '100%', maxWidth: 820, margin: '0 auto' } as const;

export const Chat: React.FC<{ api: Api }> = ({ api }) => {
  const chat = useChat(api);
  const [editing, setEditing] = useState<{ thread: Thread; at: number } | null>(null);
  const active = chat.threads.find((t) => t.id === chat.activeId);
  const messages = active?.messages ?? [];
  const scrollRef = useRef<HTMLDivElement>(null);

  // Follow the answer as it streams in.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const composer = <Composer asking={chat.asking} onSend={(t) => chat.send(t)} onStop={chat.stop} />;
  const error = chat.pageError && (
    <>
      <EuiCallOut color="danger" title={chat.pageError} />
      <EuiSpacer size="s" />
    </>
  );

  return (
    <EuiFlexGroup alignItems="stretch" style={{ height: 'calc(100vh - 230px)', minHeight: 360 }}>
      <EuiFlexItem grow={false} style={{ width: 260, overflowY: 'auto' }}>
        <ThreadList
          threads={chat.threads}
          activeId={chat.activeId}
          asking={chat.asking}
          onOpen={chat.open}
          onNew={chat.newChat}
          onRename={chat.rename}
          onDelete={chat.remove}
        />
      </EuiFlexItem>
      <EuiFlexItem style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {messages.length === 0 ? (
          // Empty chat: welcome and input in the middle, like a fresh assistant page.
          <div style={{ ...COLUMN, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            {error}
            <EuiTitle size="l">
              <h2 style={{ textAlign: 'center' }} data-test-subj="proxyAskWelcome">
                {i18n.translate('proxyAsk.chat.welcomeTitle', { defaultMessage: 'Bonjour, bienvenue !' })}
              </h2>
            </EuiTitle>
            <EuiSpacer size="s" />
            <EuiText textAlign="center" color="subdued">
              <p>
                {i18n.translate('proxyAsk.chat.welcomeBody', {
                  defaultMessage: 'Posez une question sur vos données, je m’occupe du reste.',
                })}
              </p>
            </EuiText>
            <EuiSpacer size="l" />
            {composer}
          </div>
        ) : (
          <>
            <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', paddingRight: 8 }}>
              <div style={COLUMN}>
                {messages.map((m, i) => (
                  <React.Fragment key={i}>
                    <Message
                      message={m}
                      loading={chat.asking && i === messages.length - 1 && m.role === 'assistant'}
                      onEdit={m.role === 'user' && !chat.asking ? () => setEditing({ thread: active!, at: i }) : undefined}
                    />
                    <EuiSpacer size="s" />
                  </React.Fragment>
                ))}
              </div>
            </div>
            <EuiSpacer size="s" />
            <div style={COLUMN}>
              {error}
              {composer}
            </div>
          </>
        )}
      </EuiFlexItem>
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
    </EuiFlexGroup>
  );
};
