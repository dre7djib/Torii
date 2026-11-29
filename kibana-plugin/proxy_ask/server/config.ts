import { schema, type TypeOf } from '@kbn/config-schema';

// Empty on purpose: the plugin only relays to the proxy through Kibana's own ES connection.
export const configSchema = schema.object({});
export type ProxyAskConfig = TypeOf<typeof configSchema>;
