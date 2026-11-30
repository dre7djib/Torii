import type { CoreSetup, Plugin } from '@kbn/core/public';
import type { SharePluginStart } from '@kbn/share-plugin/public';
import { PLUGIN_ID, PLUGIN_NAME } from '../common';

export class ProxyAskPlugin implements Plugin<Record<string, never>, Record<string, never>> {
  public setup(core: CoreSetup<{ share?: SharePluginStart }>) {
    core.application.register({
      id: PLUGIN_ID,
      title: PLUGIN_NAME,
      async mount(params) {
        const [coreStart, { share }] = await core.getStartServices();
        const { renderApp } = await import('./application');
        return renderApp(coreStart, params, share);
      },
    });
    return {};
  }

  public start() {
    return {};
  }

  public stop() {}
}
