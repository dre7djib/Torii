import React, { useRef, useState } from 'react';
import { i18n } from '@kbn/i18n';
import { EuiButton, EuiFlexGroup, EuiFlexItem, EuiTextArea } from '@elastic/eui';

export const Composer: React.FC<{
  asking: boolean;
  onSend: (text: string) => Promise<boolean>;
  onStop: () => void;
}> = ({ asking, onSend, onStop }) => {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const send = async () => {
    const t = text;
    setText('');
    inputRef.current?.focus();
    if (!(await onSend(t))) setText(t);
  };
  return (
    <EuiFlexGroup gutterSize="s" alignItems="stretch" responsive={false}>
      <EuiFlexItem style={{ minWidth: 0 }}>
        <EuiTextArea
          fullWidth
          rows={2}
          resize="vertical"
          inputRef={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter adds a line; never send mid IME composition.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!asking) send();
            }
          }}
          placeholder={i18n.translate('proxyAsk.composer.placeholder', {
            defaultMessage: 'Ask a question (Shift+Enter for a new line)',
          })}
          aria-label={i18n.translate('proxyAsk.composer.label', { defaultMessage: 'Question' })}
          data-test-subj="proxyAskInput"
        />
      </EuiFlexItem>
      <EuiFlexItem grow={false}>
        {asking ? (
          <EuiButton style={{ height: '100%' }} color="danger" iconType="stop" onClick={onStop} data-test-subj="proxyAskStop">
            {i18n.translate('proxyAsk.composer.stop', { defaultMessage: 'Stop' })}
          </EuiButton>
        ) : (
          <EuiButton style={{ height: '100%' }} fill onClick={send} isDisabled={!text.trim()} data-test-subj="proxyAskSend">
            {i18n.translate('proxyAsk.composer.ask', { defaultMessage: 'Ask' })}
          </EuiButton>
        )}
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};
