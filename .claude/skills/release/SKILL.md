---
name: release
description: Publish a Torii version (tag, Release workflow, Docker Hub images, Kibana plugin zips) and verify it. Use for "release", "tag", "publish v0.x.y", "pre-release", "add a Kibana patch", or when a release fails.
---

# Releasing Torii

Torii is published by a `vX.Y.Z` tag that triggers `.github/workflows/release.yml`. Never push a tag, delete a tag or a release, or touch Docker Hub without the user's explicit approval: these actions are public.

## What a tag produces

| Job | Result |
| --- | --- |
| `versions` | validates the tag (`^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$`, so no `+`) and reads `kibana-versions.json` |
| `proxy` (GoReleaser) | linux/darwin/windows binaries, `torii_<v>_<os>_<arch>` archives, `checksums.txt`, GitHub release, image `dredjib/torii:<v>` + `latest` |
| `plugin` (one run per Kibana version) | `torii-kibana-<v>_kbn<K>.zip` attached to the release, image `dredjib/torii-kibana:<v>-<K>` and `<K>` |

A pre-release (`vX.Y.Z-rc.N`) is marked "Pre-release" and gets neither `latest` nor the `<K>` tag.
The GitHub repository is `Torii` and the Docker Hub namespace is `dredjib` (not `dre7djib`, which is the GitHub account).

## Prerequisites (once)

1. Docker Hub repositories `dredjib/torii` and `dredjib/torii-kibana`.
2. GitHub secrets (Settings → Secrets → Actions, *Secrets* tab): `DOCKERHUB_USERNAME` = `dredjib`, `DOCKERHUB_TOKEN` = a Docker Hub token with Read & Write. Check with `gh secret list --repo dre7djib/Torii`.
3. `gh` signed in (`gh auth status`).

## Procedure

1. **Pick the version.** SemVer. A fix with no interface change is a patch. Never move or reuse a published tag: fix, then publish the next version.
2. **Pre-release first** (`vX.Y.Z-rc.1`) when the workflow, a Dockerfile or the Go version changed since the last release. Otherwise go straight to the stable version.
3. **Check the state.** `git fetch --tags`; CI and Security green on `develop` (`gh run list --branch develop`); no pending fix PR.
4. **Bring `main` up to date.** PR `develop` → `main`, merged with a **merge commit, never a squash** (a squash recreates conflicts on every file changed on both sides). On conflict: merge `main` into `develop` on a branch, keep the `develop` side (`git checkout --ours`), check that the tree is identical to `develop`, then PR it as a merge commit.
5. **Tag `main`** (never `develop` for a stable version), annotated tag:
   ```bash
   git fetch origin --tags
   git tag -a vX.Y.Z -m "Torii vX.Y.Z" origin/main
   git push origin vX.Y.Z
   ```
6. **Follow the workflow.** `gh run list --workflow Release --limit 2`, then `gh run watch <id> --exit-status` (about 8 minutes). Three green jobs expected.
7. **Verify** (see below).
8. **Docker Hub**: paste the descriptions (short ≤ 100 characters + Overview) and delete leftover tags from earlier attempts by hand.

## Checks after the release

- GitHub release: not "Pre-release" for a stable version; `checksums.txt`, 5 archives (`linux_amd64`, `linux_arm64`, `darwin_amd64`, `darwin_arm64`, `windows_amd64`), `torii-kibana-<v>_kbn<K>.zip`.
- Docker Hub: `dredjib/torii:<v>` and `latest`; `dredjib/torii-kibana:<K>` and `<v>-<K>`; no `X.Y` tag.
- Vulnerabilities: `docker scout quickview dredjib/torii:<v>` must show `0C 0H 0M 0L`. To check the binary itself: extract `/usr/local/bin/proxy` (`docker create` + `docker cp`, into the current directory, no absolute Windows path) and run `govulncheck -mode binary`. The Kibana image inherits Elastic's Node vulnerabilities: they are only fixed by a Kibana patch release.
- Platform: on Windows, `docker scout` may fail to pull the Kibana image (`no child with platform`); that is not a defect of the image.

## Adding a Kibana patch

Add the version to `kibana-versions.json`, merge, then run the workflow by hand (`workflow_dispatch`, input `kibana_version`, optional `tag`). Only the `plugin` job runs, against an existing release: the zip is added to the release and the image is pushed. The tag must match the regex above; an old tag whose code has no `kibana/Dockerfile.release` fails.

## Known pitfalls (already hit)

- **Go version.** `go-version-file: go.mod` installs exactly `go 1.26.0`: 48 standard-library vulnerabilities in the published binary. The workflows use `go-version: "1.26"` with `check-latest: true`, and `security.yml` scans with the same version. When a new Go release fixes vulnerabilities, republish (new patch version) even with no code change.
- **`jq` in `release.yml`**: inside a `jq` string write `\\.`, not `\.`.
- **`docker/metadata-action`** ignores text added after `{{version}}` in a `type=semver` pattern: the `<v>-<K>` tag is built with `type=raw` and the `VERSION` environment variable.
- **Re-running a job** replays the same merge commit (the PR's at first trigger). After another PR is merged, use *Update branch* or push a commit, not *Re-run*.
- **Docker tags**: no `X.Y` tag. `latest` only exists for a stable version.
- **Git Bash on Windows**: `export MSYS_NO_PATHCONV=1` before `docker run -v ...:/path`, otherwise the container path is converted.
- **Invalid Docker Hub credentials** (`unauthorized: incorrect username or password`): check the value of `DOCKERHUB_USERNAME` first (`dredjib`), then regenerate the token.
- **Local image**: the root `Dockerfile` (Alpine, used by the demo, whose healthcheck needs `wget`) is not the published image (`Dockerfile.goreleaser`, distroless). Scan them separately.

## After a release with vulnerabilities

Fix, merge, publish the next patch (`v0.2.0` → `v0.2.1`), verify with Scout, then mark the old version as deprecated in its GitHub release. Do not delete its artifacts without warning users.
