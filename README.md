# @udan/digital-assistant-sdk

Core SDK for the Digital Assistant (UDA): a browser-embedded library that records and replays user
click/hover sequences, manages recording/playback state in a Redux store, and talks to the UDA backend
through a Keycloak-authenticated HTTP client. It is built with webpack as ESM and CommonJS bundles
and consumed by browser extensions and host web apps.

## Development

Requires Node.js 22+.

```bash
npm ci
cp environments/local.env.example environments/local.env   # fill in values
npm run check          # Prettier, ESLint, tsc, and Jest with 85% line coverage floor
npm run api:check      # check public exports against the two API reports in etc/
npm run build          # output in dist/ (not committed)
npm run test:contract  # check built bundle against test/contract/openapi.yaml
npm run test:browser   # run Playwright Chromium suite against built bundle
npm run docs:lint      # lint gated Markdown documentation
```

Run `npm run pack:check <package.tgz>` to verify an `npm pack` tarball without rebuilding. Pack a production build
(`npm run build:prod`): the check limits the size of the `browser-env` bundles.

Quality baselines are tracked in [`docs/agentic-readiness/digital-assistant-sdk-quality-baseline.json`](docs/agentic-readiness/digital-assistant-sdk-quality-baseline.json) (ESLint cap: 284 warnings) and [`jest.config.ts`](jest.config.ts) (85% line coverage floor).

## Architecture and documentation

- [`AGENTS.md`](AGENTS.md): full command list, architecture map, conventions, and quality rules.
- [`docs/README.md`](docs/README.md): documentation index and authoring guides.
- [`docs/architecture/overview.md`](docs/architecture/overview.md): components, data stores, state persistence, session flow, and playback handlers.
- [`docs/adr/README.md`](docs/adr/README.md): architecture decision records.

## Using the SDK

- [`USAGE.md`](USAGE.md): installing, the runtime keys (`environment`, `apiBaseUrl`, `realm`, ...), precedence, deprecated `editingSlice`, tolerant-reader models, host-page script tags, and the `UDASdkReady` rule for pages that talk to the browser extension.
- `@udan/digital-assistant-sdk/browser-env`: `checkBrowser`, `getBrowserVar` and `checkScreenSize` without the rest of the SDK ([`USAGE.md`](USAGE.md#browser-and-screen-checks-only)).
- [`sample/index.html`](sample/index.html): a runnable host page.
- The Chrome extension that embeds this SDK lives in the `Digital_Assistant_Client` repository; its README explains how TEST and PROD are chosen at runtime.
- To try an SDK change in that extension, run the Client with `UDAN_SDK_PATH=<path to this checkout> npm start` (development builds only) or, from the workspace, `./udan sdk try --run <id>` (CI artifact `sdk-tarball`). See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Releases

Releases are automated with Release Please from Conventional Commits, flowing `dev` → `main`.
See [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md). A release is packed once in CI, published to npm under the `next` tag and moved to `latest` by a maintainer only after the Client has passed a TEST deploy ("Promotion and rollback" in that file). For a TEST deploy without a release, a maintainer can stage a `-dev.` prerelease from `dev` under the `dev` tag. A prerelease never gets `latest` or `next`, and the Client PROD release refuses it ("LOCAL, TEST and PROD" in that file).

## Repository layout notes

- `dist/` is build output, generated in CI and never committed.
- `artefacts/` is an untracked scratch directory for agents and developers (plans, handoff notes,
  reports). Everything in it is gitignored; nothing there is part of the project.
