import type { PluginInitializer } from '@kbn/core/server';
import { ProxyAskPlugin } from './plugin';
import { configSchema } from './config';

export const plugin: PluginInitializer<Record<string, never>, Record<string, never>> = (ctx) =>
  new ProxyAskPlugin(ctx);

export const config = { schema: configSchema };
