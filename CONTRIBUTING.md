# Contributing

Thank you for helping. This page says how a change reaches `dev`. Setup and the commands are in
[`README.md`](README.md) and [`AGENTS.md`](AGENTS.md) section 3; the docs rules are in
[`docs/STYLE_GUIDE.md`](docs/STYLE_GUIDE.md).

## Make a change

1. Branch from `dev`: `git switch -c <type>/<topic> origin/dev` (for example `fix/token-refresh`).
2. Run `npm install` once. It installs the local hooks (lefthook); run `npx lefthook install` if a clone has none.
3. Make the change, with tests beside the code in `src/**/__tests__/`.
4. Run `npm run check` (format, lint, type check, tests with the coverage floor), `npm run api:check`
   and `npm run build`.
5. Update the docs in the same change when it alters a public interface, behaviour or a decision.

## Public API report and package checks

Two reports list the public API of the SDK, one for each entry point:

- [`etc/digital-assistant-sdk.api.md`](etc/digital-assistant-sdk.api.md): the main entry.
- [`etc/digital-assistant-sdk-browser-env.api.md`](etc/digital-assistant-sdk-browser-env.api.md): the `browser-env`
  entry.

[API Extractor](https://api-extractor.com/) generates them from the source; do not edit them by hand.

- `npm run api:check` fails when the public API differs from a report. CI runs it.
- `npm run api:update` rewrites both reports. Run it after you change the public API, read the diff and
  commit it with the change. A removed or changed line can break the callers of the SDK.

CI also packs the built package and runs `publint` and `@arethetypeswrong/cli` on the tarball. Their
versions are pinned in `scripts/ci/pack-tools`. To run the same checks, run `npm run build:prod`, then:

```sh
npm pack --ignore-scripts
npm run pack:check -- <tarball>.tgz
```

The package check needs access to the npm registry.

## Try your change in the Client

Test an SDK change in the Client browser extension before any release. Run `npm start` here, then start the Client with
`UDAN_SDK_PATH=<path to this checkout> npm start` (development builds only). Or, from the workspace, run
`./udan sdk try --run <id>` or `--pr <n>` to install the CI artifact `sdk-tarball`, and `./udan sdk reset` to go back.
CI also runs the Client tests against the tarball of every pull request to `dev` and `main` (`consumer-compat.yml`).
A maintainer can stage an npm `-dev.` prerelease with tag `dev` for a Client TEST deploy. See
[`RELEASE_PROCESS.md`](RELEASE_PROCESS.md), "LOCAL, TEST and PROD".

## Commits and pull requests

- Every commit subject and every pull request title is a Conventional Commit: `<type>(<scope>): <description>`.
  Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`.
- Open the pull request into `dev`. Fill in the template.
- CI must be green: the required checks are `CI Gate` and `Conventional Commit Title`.
- A maintainer adds the pull request to the merge queue. `dev` squash-merges, so the title becomes the commit.
- `main` takes only the `dev` promotion and release-please pull requests
  ([`RELEASE_PROCESS.md`](RELEASE_PROCESS.md)).

## Rules that block a merge

- Never commit a secret, an env file or a value from one. `environments/local.env.example` holds key names and two public log-level defaults only.
- Never edit, skip or delete a test to make it pass.
- Never raise the ESLint warning budget or lower the coverage floor without the maintainer
  (`docs/agentic-readiness/digital-assistant-sdk-quality-baseline.json`).

Report a security problem privately, as [`SECURITY.md`](SECURITY.md) says.
