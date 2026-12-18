# 0007. Publish dev prereleases to npm under the dev tag

## Context

Trying an SDK change in the Client browser extension needed a full release: a Release Please PR, a tarball staged on
`next` and a maintainer approval. That is too slow for a change that only needs a TEST deploy. The release model stays
as [ADR 0002](0002-branch-and-release-model.md) says. This ADR adds a second, separate path for TEST only.

Two facts shape the design. The npm trusted publisher in use names the GitHub environment `production`, and that
environment accepts deployments from `main` only. The Client must also be unable to ship a prerelease to PROD. The
steps are in [`RELEASE_PROCESS.md`](../../RELEASE_PROCESS.md), "Prereleases for TEST (npm tag dev)".

## Decision

1. `.github/workflows/release-and-sync.yml` has a `workflow_dispatch` path. It runs from `refs/heads/dev` only; any
   other ref fails with a visible error. The path skips Release Please, the attach, back-merge and `next` publish jobs.
2. The version is `<next-minor>-dev.<run_number>.<sha7>`. For package version `0.15.0` this is `0.16.0-dev.42.abc1234`.
   The job builds and packs once and changes no commit, tag or GitHub release.
3. The publish job runs `npm stage publish <tarball> --tag dev --provenance --access public` with the pinned npm.
   A maintainer accepts the staged version on npmjs.com with 2FA. A prerelease never gets the `latest` or `next` tag.
4. The publish job uses the GitHub environment `npm-prerelease`, which allows the branch `dev` only. A second npm
   trusted publisher names the same workflow file `release-and-sync.yml` and the environment `npm-prerelease`. It
   allows staged publishing and no dist-tag changes. The `production` environment and its publisher stay as they are.
5. Releases and prereleases use separate concurrency groups (`release-and-sync-<event>`). A prerelease never cancels
   or delays a release.
6. The Client PROD release refuses a prerelease, a non-exact pin and a package that does not come from
   `registry.npmjs.org` (workspace ADR 0005, listed in the [workspace ADR index](https://github.com/Digital-Assistant/udan-workspace/blob/dev/docs/adr/README.md)).
   A real release must replace a prerelease pin before the Client goes to PROD.
7. `consumer-compat.yml` also runs on pull requests to `dev` and `main`, so the Client tests run against the tarball
   of the pull request.

```mermaid
flowchart LR
  D["dispatch from dev"] --> R{"ref is dev?"}
  R -->|"no"| X["Run fails"]
  R -->|"yes"| P["pack once: next-minor-dev.run.sha7"]
  P --> S["stage on npm, tag dev<br/>environment npm-prerelease"]
  S --> A["Maintainer accepts with 2FA"]
  A --> T["Client PR pins the exact version<br/>deploy to TEST"]
  T --> G{"Client PROD guard"}
  G -->|"prerelease"| F["Release refused"]
  G -->|"real release pinned"| OK["PROD allowed"]
```

## Alternatives Considered

| Alternative | Why it is rejected |
| --- | --- |
| Allow `dev` in the `production` environment | It blurs the PROD boundary: one environment would publish both PROD releases and test builds |
| A publisher without staged publishing | No human checks the version before it is public |
| GitHub Packages | The Client and host apps install from `registry.npmjs.org`; a second registry adds an install path the PROD guard must also check |
| Verdaccio | A hosted registry to run and secure, for a job that a tag on npm does the same way |

## Consequences

### Positive

- A change reaches the Client TEST build in minutes, without a release.
- The PROD path is unchanged and stays behind its own environment, publisher and guard.

### Negative / Trade-offs

- npm versions are permanent. Old `-dev` versions stay on npm, so deprecate them with `npm deprecate`.
- The owner creates the `npm-prerelease` environment and the second trusted publisher by hand, once.
- An unused trusted publisher expires after 2 days, so create it right before the first run.
