import type { CoreSetup, Logger, Plugin, PluginInitializerContext } from '@kbn/core/server';
import { registerConversationsRoutes } from './routes/conversations';
import { registerMeRoute } from './routes/me';
import { registerQueryRoute } from './routes/query';
import { registerQuestionRoute } from './routes/question';
import { registerUsageRoute } from './routes/usage';

// Thin relays to the proxy's /_proxy/* routes. All access control stays in the proxy.
export class ProxyAskPlugin implements Plugin<Record<string, never>, Record<string, never>> {
  private readonly logger: Logger;

  constructor(ctx: PluginInitializerContext) {
    this.logger = ctx.logger.get();
  }

  public setup(core: CoreSetup) {
    const router = core.http.createRouter();
    const deps = { logger: this.logger };
    registerConversationsRoutes(router, deps);
    registerQuestionRoute(router, deps);
    registerUsageRoute(router, deps);
    registerMeRoute(router, deps);
    registerQueryRoute(router, deps);
    return {};
  }

  public start() {
    return {};
  }

  public stop() {}
}
