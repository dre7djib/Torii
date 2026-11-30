# Kibana plugins

## `proxy_ask` — Ask page (chat + admin usage)

Id `proxyAsk`, app `/app/proxyAsk`, server routes `/api/proxy_ask/*`. License Apache-2.0.
The plugin only relays to the proxy's `/_proxy/*` routes **as the current user**
(`asCurrentUser`, never `asInternalUser`); all access control stays in the proxy.

- `server/routes/`: `conversations`, `question` (SSE, unbuffered, cut upstream on abort), `usage`; shared `proxy_call.ts`.
- `public/`: EUI app (`EuiPageTemplate`, tabs Chat / Usage). Network only in `api.ts`; reducer in `state/threads.ts`; CSV in `lib/csv.ts`.
- Usage returns 403 to non-admins: the panel shows one line, no figure.
- Strings: English `defaultMessage`, French in `translations/fr-FR.json` (declared in `.i18nrc.json`); shown when Kibana runs with `i18n.locale: fr-FR`.
- "Open in Discover" uses the optional `share` plugin's `DISCOVER_APP_LOCATOR`; no button without it.
- No Kibana feature registered: roles from the sync give `read` or `all`.

EUI and `@kbn/*` come from Kibana at runtime (checkout `v8.19.23`); re-check them on a 9.x move (TR-02).

Build and test (inside a Kibana checkout, plugin copied to `plugins/proxy_ask`):

```
node scripts/jest --config plugins/proxy_ask/jest.config.js
cd plugins/proxy_ask && node ../../scripts/plugin_helpers build --kibana-version <version>
```

Image: `DOCKER_BUILDKIT=1 docker build -f kibana/Dockerfile -t proxy-elk-kibana .` from the repo root.
The zip it produces is what you install on an existing Kibana with `bin/kibana-plugin install`.

Renaming from `spikeAsk`: URLs `/app/spikeAsk`, `SPIKEASK_*` variables and bookmarks are gone.

`spike/kibana-plugin/spike_ask` stays as a frozen reference. `spike_smtp_mail` stays in `spike/` until AL-03.
