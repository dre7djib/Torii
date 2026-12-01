import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import type { AppMountParameters, CoreStart } from '@kbn/core/public';
import type { SharePluginStart } from '@kbn/share-plugin/public';
import { i18n } from '@kbn/i18n';
import { EuiTab, EuiTabs, EuiTitle } from '@elastic/eui';
import { PLUGIN_NAME } from '../common';
import { createApi } from './api';
import type { TimeRange } from './state/types';
import { Chat } from './components/chat';
import { UsagePanel } from './components/usage_panel';

export type DiscoverHref = (esql: string, range?: TimeRange) => string;

const ProxyAskApp: React.FC<{ http: CoreStart['http']; discoverHref?: DiscoverHref }> = ({ http, discoverHref }) => {
  const [api] = useState(() => createApi(http));
  const [view, setView] = useState<'chat' | 'usage'>('chat');
  const tabs = [
    { id: 'chat' as const, label: i18n.translate('proxyAsk.tab.chat', { defaultMessage: 'Chat' }) },
    { id: 'usage' as const, label: i18n.translate('proxyAsk.tab.usage', { defaultMessage: 'Usage' }) },
  ];
  return (
    <div
      style={{
        // The Kibana page grows with its content, which pushed the composer below the fold.
        height: 'calc(100vh - var(--euiFixedHeadersOffset, 96px))',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          flexShrink: 0,
          columnGap: 12,
          padding: '2px 8px 0',
          borderBottom: '1px solid var(--euiColorLightShade)',
        }}
      >
        <EuiTitle size="xs">
          <h1>{PLUGIN_NAME}</h1>
        </EuiTitle>
        <EuiTabs size="s">
          {tabs.map((t) => (
            <EuiTab key={t.id} isSelected={view === t.id} onClick={() => setView(t.id)}>
              {t.label}
            </EuiTab>
          ))}
        </EuiTabs>
      </div>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 8 }}>
        {/* Chat stays mounted so an answer streaming in is not lost when switching tabs. */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: view === 'chat' ? 'flex' : 'none', overflow: 'hidden' }}>
          <Chat api={api} discoverHref={discoverHref} />
        </div>
        {view === 'usage' && (
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <UsagePanel api={api} />
          </div>
        )}
      </div>
    </div>
  );
};

export function renderApp(core: CoreStart, { element }: AppMountParameters, share?: SharePluginStart) {
  // Discover's locator takes an ES|QL query directly; no share plugin or no Discover = no button.
  const locator = share?.url.locators.get('DISCOVER_APP_LOCATOR');
  const discoverHref = locator ? (esql: string, range?: TimeRange) => locator.getRedirectUrl({ query: { esql }, ...(range && { timeRange: range }) }) : undefined;
  ReactDOM.render(core.rendering.addContext(<ProxyAskApp http={core.http} discoverHref={discoverHref} />), element);
  return () => ReactDOM.unmountComponentAtNode(element);
}
