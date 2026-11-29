import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import type { AppMountParameters, CoreStart } from '@kbn/core/public';
import { i18n } from '@kbn/i18n';
import { EuiPageTemplate, EuiTab, EuiTabs, EuiTitle } from '@elastic/eui';
import { PLUGIN_NAME } from '../common';
import { createApi } from './api';
import { Chat } from './components/chat';
import { UsagePanel } from './components/usage_panel';

const ProxyAskApp: React.FC<{ http: CoreStart['http'] }> = ({ http }) => {
  const [api] = useState(() => createApi(http));
  const [view, setView] = useState<'chat' | 'usage'>('chat');
  const tabs = [
    { id: 'chat' as const, label: i18n.translate('proxyAsk.tab.chat', { defaultMessage: 'Chat' }) },
    { id: 'usage' as const, label: i18n.translate('proxyAsk.tab.usage', { defaultMessage: 'Usage' }) },
  ];
  return (
    <EuiPageTemplate restrictWidth={false}>
      <EuiPageTemplate.Section paddingSize="s" grow>
        <EuiTitle size="s">
          <h1>{PLUGIN_NAME}</h1>
        </EuiTitle>
        <EuiTabs size="s">
          {tabs.map((t) => (
            <EuiTab key={t.id} isSelected={view === t.id} onClick={() => setView(t.id)}>
              {t.label}
            </EuiTab>
          ))}
        </EuiTabs>
        {/* Chat stays mounted so an answer streaming in is not lost when switching tabs. */}
        <div hidden={view !== 'chat'} style={{ paddingTop: 12 }}>
          <Chat api={api} />
        </div>
        {view === 'usage' && <UsagePanel api={api} />}
      </EuiPageTemplate.Section>
    </EuiPageTemplate>
  );
};

export function renderApp(core: CoreStart, { element }: AppMountParameters) {
  ReactDOM.render(core.rendering.addContext(<ProxyAskApp http={core.http} />), element);
  return () => ReactDOM.unmountComponentAtNode(element);
}
