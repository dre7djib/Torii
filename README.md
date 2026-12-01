# Torii

Torii, open source authentication and authorization proxy for Elasticsearch and Kibana.

Authentication and authorization proxy in front of self-hosted Elasticsearch, with an AI assistant integrated into Kibana through a minimal plugin. Open source (Apache-2.0).

## Why

Some of Elasticsearch's security features (LDAP and Active Directory, SSO, audit) are reserved for paid tiers. This project brings them in front of Elasticsearch as an external proxy, without touching Elastic's code or its license check.

## Principles

- **Deny by default**: any unrecognized route or action is denied.
- **User's rights**: the AI never has more rights than the logged-in person.
- **Read-only** for everything the AI generates.
- **Transparency**: the generated query is always visible and replayable.
- **Self-hosted Kibana only**; Elastic Cloud is out of scope.

## Roadmap

| Milestone | Content | Deliverable |
| --- | --- | --- |
| 1 | Authentication (OIDC, LDAP/AD), ACL, audit, secrets | A proxy usable on its own in front of Elasticsearch |
| 2 | AI assistant, Kibana plugin, teams and spaces | The "Ask" page in Kibana |
| 3 | MCP server, log analysis | MCP access and AI analysis of a specific log |

Target versions: Elasticsearch and Kibana 8.19. A 9.x version will be added afterwards.

## Releases & supported versions

Project versions follow [SemVer](https://semver.org/) and are independent of Elastic's. Pushing a tag `vX.Y.Z` builds everything; the list of supported Kibana versions lives in [`kibana-versions.json`](kibana-versions.json).

| Kibana | Plugin zip |
| --- | --- |
| 8.19.23 | `torii-kibana-<version>_kbn8.19.23.zip` |

Kibana only loads a plugin built for its **exact** version (patch included), so there is one zip per Kibana version. When Elastic ships a new patch, run the *Release* workflow manually with `kibana_version` to add a zip to an existing release.

**Proxy binary (no Docker).** Download `torii_<version>_<os>_<arch>` (`tar.gz`, `zip` on Windows; linux/macOS amd64+arm64, windows amd64) from the [Releases](https://github.com/dre7djib/Torii/releases) page, check it against `checksums.txt` (SHA-256), and unpack. Linux archives include `systemd/install.sh` (see `deploy/systemd`).

**Kibana plugin zip.** On an existing Kibana of the matching version, then restart it:

```bash
bin/kibana-plugin install file:///path/to/torii-kibana-<version>_kbn<kibanaVersion>.zip
```

**Docker images** (linux/amd64, linux/arm64):

| Image | Tags |
| --- | --- |
| `dre7djib/torii` | `X.Y.Z`, `X.Y`, `latest` |
| `dre7djib/torii-kibana` | `<kibanaVersion>` (newest Torii for that Kibana), `X.Y.Z-<kibanaVersion>` (pinned) |

For example `docker pull dre7djib/torii-kibana:8.19.23` gives the latest Torii built for Kibana 8.19.23.

Pre-releases (`vX.Y.Z-rc1`) get no `X.Y`, `latest` or `<kibanaVersion>` tag.

## Running the proxy image

The proxy ships as a Docker image (no demo compose, no Kibana image). Config stays 100% file-based: mount your YAML read-only and pass secrets (`${env:...}` refs in the YAML) as environment variables.

```bash
docker build -t torii .
docker run --rm -p 8080:8080 \
  -e SESSION_SECRET=... -e ES_API_KEY=... \
  -e ES_RUN_AS_PASSWORD=... -e ES_SHADOW_PASSWORD=... \
  -v "$PWD/configs/my-proxy.yaml:/etc/proxy/proxy.yaml:ro" \
  torii
curl -sf localhost:8080/health   # liveness, no auth
curl -sf localhost:8080/metrics | head  # Prometheus, no auth
```

The image runs as non-root (uid 65532) and never embeds `configs/proxy.example.yaml` as a runtime config — mounting a real config is mandatory.

## Contributing

The project does not yet accept external contributions. When it does, each commit carries a `Signed-off-by` line under the [Developer Certificate of Origin 1.1](DCO).

Commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/). Enable the enforcing hook once per clone:

```
git config core.hooksPath .githooks
```

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please do not open a public issue for a vulnerability.

## License

[Apache-2.0](LICENSE).
