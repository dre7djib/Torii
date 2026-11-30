# Kibana 8.19.23 image + proxy_ask plugin, built in two stages: the Kibana
# distributable no longer ships @kbn/optimizer, so the plugin is precompiled
# with the Kibana monorepo tooling, then installed with bin/kibana-plugin.
#
# Build facts (inherited from the spike, verified there):
#   - kibana.json needs `owner.name`;
#   - `plugin_helpers build` needs --kibana-version (no TTY for the prompt);
#   - the build refuses to run as root, so it runs as the `node` user;
#   - Node must be the exact patch Kibana pins (24.21.0 for 8.19.23);
#   - full build takes 7 to 10 minutes.
#
# The context is the repository root:
#   DOCKER_BUILDKIT=1 docker build -f kibana/Dockerfile -t proxy-elk-kibana .
# Cache: the Kibana clone layer comes BEFORE the plugin copy.

# ---- Stage 1: build the plugin inside a Kibana monorepo checkout ----
# Node version pinned to the exact patch (runtime finding, see
# spike/README.md#sp-06): Kibana 8.19.23 refuses to start its bootstrap
# on any version other than the one in its .node-version/.nvmrc, including
# a newer patch of the same minor (24.22.1 → rejected, requires
# 24.21.0 exactly) — not only a different major (20 → also rejected).
FROM node:24.21.0-bookworm AS plugin-builder
ARG KIBANA_TAG=v8.19.23
WORKDIR /build

RUN corepack enable \
    && git clone --depth 1 --branch ${KIBANA_TAG} https://github.com/elastic/kibana.git kibana

# Runtime finding: `pnpm kbn bootstrap --allow-root` is enough for
# the bootstrap itself, but the plugin's internal webpack build task
# (`buildWebpackPackages`, invoked by `plugin_helpers build`) re-checks
# "Kibana should not be run as root" on its own without exposing a clean
# `--allow-root` flag (rejected by the `plugin_helpers` option parser,
# "Unknown flag(s)"). Simpler and more correct than looking for an extra
# workaround: build as the non-root `node` user (already present in the
# official `node:*-bookworm` image), which needs no `--allow-root` anywhere.
# Plugin copied after the clone layer (cached); bootstrap is verified in this order.
# chown the clone before the plugin copy so a plugin-only change does not
# re-walk the whole Kibana tree (that step is tens of minutes on Docker Desktop).
RUN chown -R node:node /build
COPY --chown=node:node kibana-plugin/proxy_ask /build/kibana/plugins/proxy_ask
USER node
WORKDIR /build/kibana
# pnpm kbn bootstrap installs the whole monorepo's dependencies (required:
# the plugin's @kbn/core, @kbn/config-schema types come from here), then
# plugin-helpers build compiles only proxy_ask into a distributable zip.
RUN corepack prepare pnpm@$(node -p "require('./package.json').engines.pnpm") --activate \
    && pnpm kbn bootstrap --no-validate \
    && cd plugins/proxy_ask \
    && node ../../scripts/plugin_helpers build --kibana-version=$(node -p "require('../../package.json').version")

# ---- Stage 2: official Kibana image + plugin installed ----
FROM docker.elastic.co/kibana/kibana:8.19.23
COPY --from=plugin-builder /build/kibana/plugins/proxy_ask/build/*.zip /tmp/proxy_ask.zip
RUN /usr/share/kibana/bin/kibana-plugin install file:///tmp/proxy_ask.zip \
    && /usr/share/kibana/bin/kibana --optimize
