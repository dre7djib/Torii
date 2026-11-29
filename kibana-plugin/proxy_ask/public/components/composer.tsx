import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import { EuiButton, EuiFieldText, EuiFlexGroup, EuiFlexItem } from '@elastic/eui';

export const Composer: React.FC<{
  asking: boolean;
  onSend: (text: string) => Promise<boolean>;
  onStop: () => void;
}> = ({ asking, onSend, onStop }) => {
  const [text, setText] = useState('');
  const send = async () => {
    const t = text;
    setText('');
    if (!(await onSend(t))) setText(t);
  };
  return (
    <EuiFlexGroup gutterSize="s" responsive={false}>
      <EuiFlexItem>
        <EuiFieldText
          fullWidth
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder={i18n.translate('proxyAsk.composer.placeholder', { defaultMessage: 'Ask a question' })}
          data-test-subj="proxyAskInput"
        />
      </EuiFlexItem>
      <EuiFlexItem grow={false}>
        {asking ? (
          <EuiButton color="danger" iconType="stop" onClick={onStop} data-test-subj="proxyAskStop">
            {i18n.translate('proxyAsk.composer.stop', { defaultMessage: 'Stop' })}
          </EuiButton>
        ) : (
          <EuiButton fill onClick={send} isDisabled={!text.trim()} data-test-subj="proxyAskSend">
            {i18n.translate('proxyAsk.composer.ask', { defaultMessage: 'Ask' })}
          </EuiButton>
        )}
      </EuiFlexItem>
    </EuiFlexGroup>
  );
};
