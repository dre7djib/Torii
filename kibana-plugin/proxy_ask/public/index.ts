import type { PluginInitializer } from '@kbn/core/public';
import { ProxyAskPlugin } from './plugin';

export const plugin: PluginInitializer<Record<string, never>, Record<string, never>> = () =>
  new ProxyAskPlugin();
