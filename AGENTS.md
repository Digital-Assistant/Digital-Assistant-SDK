# AGENTS.md

This file is read by Claude Code (through `CLAUDE.md`, which imports it) and by every tool that reads `AGENTS.md`: Augment Code, Bolt (StackBlitz), Charm Crush, Cline, Cursor, Devin, Firebase Studio, GitHub Copilot and VS Code, Goose, JetBrains Junie, Jules, Kiro, OpenAI Codex CLI, opencode, Roo Code, Sourcegraph Amp, Trae, Warp, Windsurf and Zed. Keep the rules here, not in `CLAUDE.md`.

## 1. Project Overview

`@udan/digital-assistant-sdk` is a browser-embedded Digital Assistant (UDA) SDK. It is bundled as UMD/ESM/CJS via webpack and consumed by browser extensions and standalone host apps. In production it runs entirely client-side: it records and replays user click/hover sequences (simulating DOM events, matching clickable nodes), manages a Redux store for recording/flow/validation state, calls backend APIs through a Keycloak-authenticated HTTP client, and renders step tooltips with i18n.

Stack: TypeScript 4.9 (strict, `allowJs`), Redux Toolkit + redux-thunk, webpack 5 multi-env builds, Jest 30 (jsdom) + ts-jest, ESLint 8 + Prettier, i18next, Keycloak, winston (remote logging).

## 2. Codebase-Memory-MCP Integration

This repo is indexed with codebase-memory-mcp (project: `home-kc-Projects-UDAN-Digital-Assistant-SDK`). The server is registered in `.mcp.json` (Claude Code and VS Code read it); tools that read another file copy the `codebase-memory-mcp` entry from `.mcp.json`. The `codebase-memory-mcp` binary must be on `PATH`. Re-index after you pull or switch branches (`index_repository`), and check `index_status` before you trust a result. ALWAYS prefer graph tools over grep for structural discovery:

1. `search_graph` — find functions, classes, routes, variables by pattern
2. `trace_path` — trace callers/callees (use `direction=inbound` for impact analysis)
3. `get_code_snippet` — read exact source (pass the qualified_name from `search_graph`)
4. `query_graph` — complex multi-hop Cypher patterns (complexity/hot-path queries)
5. `get_architecture` — high-level orientation (packages, hotspots, clusters)

Coverage notes (best-effort, from `index_status`):

- `dist/`, `environments/`, `node_modules/`, `.git` are excluded by design — not indexed.
- Fall back to grep for string literals, error messages, config values, and non-code files.
- Absence from index warnings is NOT a completeness guarantee; grep inside flagged ranges when uncertain.

## 3. Commands

Run from repo root.

- `npm run build` — webpack build, `local` env, development mode
- `npm run build:dev` / `build:qa` / `build:prod` — per-environment builds
- `npm run build:full` — remove `dist/` then build
- `npm start` — watch build (`--env build=local --mode=development`)
- `npm test` — Jest (jsdom)
- `npm run test:watch` — Jest watch mode
- `npm run test:coverage` — Jest with coverage (text, lcov, json, html); fails below the coverage floor (85% lines)
- `npm run test:contract` — OpenAPI contract tests against `test/contract/openapi.yaml` and the built bundle (run `npm run build` first)
- `npm run test:browser` — Playwright Chromium suite against the built bundle (run `npm run build` first)
- `npm run lint` — ESLint over `src/`, `test/` and `scripts/` (`.ts`, `.js`, `.mjs`); fails above 284 warnings (`--max-warnings`)
- `npm run lint:workflows` — actionlint and zizmor (offline) over `.github/`; needs both binaries (versions in `ci.yml` `env`)
- `npm run docs:lint` — `markdownlint-cli2` over gated Markdown pages (`docs:lint:all` checks all Markdown without failing)
- `npm run format` — Prettier write over the whole tree, minus `.prettierignore` (Markdown and tool-written files)
- `npm run format:check` — Prettier check (verify only, no writes), then `npm run lint`
- `npm run typecheck` — `tsc --noEmit`
- `npm run api:check` — emit declarations (`api:types`) and verify public API exports against `etc/digital-assistant-sdk.api.md` and `etc/digital-assistant-sdk-browser-env.api.md`
- `npm run api:update` — regenerate declarations and update both API reports locally
- `npm run check` — `format:check` (Prettier and lint) → `typecheck` → `test:coverage` (full local gate)
- `npm run pack:check` — verify an `npm pack` tarball without rebuilding (`scripts/ci/pack-check.sh <package.tgz>`); pack a production build
- `node scripts/ci/check-browser-env.mjs --dist=dist` — check the built `browser-env` bundles (run `npm run build:prod` first)
- `npm run security` — `npm audit` gate: production deps at `high` + `critical` anywhere (dev-only toolchain advisories are reported but non-blocking)
- `npm run clean` — remove `dist/`
- `npm run env:generate` — generate `environments/<BUILD_ENV>.env` from env vars (`scripts/generate-env.mjs`, default `local`; `--force` to overwrite)
- `npm run git:clean:dry` — list local branches whose upstream is gone (safe default, deletes nothing)
- `npm run git:clean` — delete those stale branches (`scripts/git-branch-janitor.mjs --apply`)

After any code change, run `npm run check` (or the individual gates) and `npm run build` to verify the bundle compiles. `dist/` is generated in CI and is **not** committed.

## 4. Architecture Map

Entry point `src/index.ts` bootstraps everything and exposes the public surface: `DigitalAssistantCore` class, `DigitalAssistantConfiguration`, `AppConfig`, `CustomConfig`, `AuthConfig`/`AuthDataConfig`, `store`, slices, selectors, services, configs, models, and utils. It also attaches `UDAPluginSDK`/`UDAGlobalConfig`/`UDAAuthConfig`/`UDAAuthDataConfig` to `window`/`global`.

A second entry point, `src/browser-env.ts` (`@udan/digital-assistant-sdk/browser-env`), exports only `checkBrowser`, `getBrowserVar`, `checkScreenSize` and the screen-check types. It must never reach a module that holds a token, session name, config, store or logger; `src/__tests__/browserEnvImports.test.ts` enforces the import list ([ADR 0009](docs/adr/0009-browser-env-entry.md)).

| Directory | Responsibility |
|---|---|
| `src/services/` | API layer + business logic: `apiClient` (axios + Keycloak interceptors), `hostAuthToken` (host-provided bearer: `setAuthToken`/`clearAuthToken`/`setAuthTokenRenewer`), `clientHeaders`, `serverNotices`, `RecordService` (HTTP methods + re-exports `recordingLifecycle`), `SearchService`, `StepEditingService`, `StepEditingWorkflow`, `AuthManager`, `TranslateService`, `ErrorLoggerService`, `trackingService`, `userService`, `UserVote` |
| `src/store/` | Redux store (`combineReducers` + inferred `RootState`) + slices (`flow`, `recording`, `editableStepForm`, `user`, `validation`, `notification`) + selectors + `middleware/storageMiddleware`. Single exported `store` instance. `editingSlice` is `@deprecated` and not mounted; use `editableStepFormSlice` |
| `src/util/` | Framework-agnostic helpers. Core DOM-matching engine under `util/node/` (`checkNode`, `searchNodes`, `isClickableNode`, `getClickedInputLabels`, `events`, `getNodeInfo`, …); `util/browser/`, `util/screen/`, `util/storage/` (`StorageUtil`, `storageHelper`), `util/translate/` (i18n), `util/playback/` (`PlaybackService`, `playbackStorage`, `matchAction`, one handler per element type in `util/playback/handlers/`), `util/recording/` (`recordingLifecycle`: `startRecording`/`cancelRecording`), `util/user/` (acyclic session chain ending in `sessionCoordinator`), `util/validation/` |
| `src/config/` | `AppConfig`, `CustomConfig`, `environment.ts` (runtime TEST/PROD resolver for the backend, token, LLM and Keycloak URLs), `constants.ts` (incl. `Environment`, `enableNodeTypeSelection`), `endpoints.ts` |
| `src/models/` | `AuthData`, `CSPData`, `UDASessionData`, plus tolerant-reader types for Server data: `RecordedObjectData` (parsed `objectdata`) and `RecordingModels` (sequences, steps, statuses, click tracking). Every field is optional and unknown fields pass through |
| `src/types/` | Global ambient type declarations (`domjson.d.ts`) |
| `artefacts/` | Untracked scratch space for agents and developers (plans, handoff notes, reports). Gitignored in full — never commit its contents or link to it from tracked files |

Known hotspots (high fan-in — treat changes here as risky): `store/middleware/storageMiddleware` (saves every persisted slice after each action; replaced the per-slice `saveStateToStorage` calls), `services/userService.getUserId`, `util/node/events.trigger`, `services/apiClient.ApiClient.post`, `util/translate/translation.translate`, `util/storage` (`StorageUtil.get`/`StorageUtil.setToStore`/`detect.getBrowserAPI`), `util/playback/playbackStorage` (`readSelectedRecordFromStore`/`getSelectedRecordFromStore`), `util/playback/matchAction`.

## 5. Build & Environment Matrix

- Webpack config: `webpack.config.js` (single config, `--env build=<local|development|production|qa>`). Output goes to `dist/` (`index.cjs.js`, `index.esm.mjs`, `index.d.ts`, `index.d.mts`, and `browser-env.cjs.js`, `browser-env.esm.mjs`, `browser-env.d.ts`, `browser-env.d.mts`).
- Environment variables are loaded per env via dotenv-webpack from `environments/<env>.env` (gitignored). `environments/local.env.example` is the committed schema; it activates dotenv-webpack `safe` mode, so every key it declares must be present in `<env>.env` (empty values are allowed). Local dev copies the example to `local.env`; CI generates `local.env` via `npm run env:generate` from environment variables.
- **Runtime environment**: one build serves TEST and PROD. `src/config/environment.ts` reads `globalThis.UDAGlobalConfig` on every call (not `window`: the extension background worker has none). Per URL: explicit page key (`apiBaseUrl`, `tokenUrl`, `llmUrl`, `keycloakUrl`) → build default for `environment` (`baseProdURL`/`baseTestURL`, `tokenProdUrl`/`tokenTestUrl`, `llmProdUrl`/`llmTestUrl`, `keycloakProdUrl`/`keycloakTestUrl`); default `PROD`. `ApiClient({ baseURL })`/`updateBaseURL()` still win for API calls. Host-page guide: `USAGE.md`.
- `scripts/ci/check-build-env.mjs` runs after the build in CI and before publish: it fails if a PROD URL default is empty or not inlined in `dist/`, or if a secret key has a value or appears in `dist/` (names only in logs). `--allow-empty-urls` turns empty URLs into warnings (PRs into `dev`).
- `scripts/ci/pack-check.sh <package.tgz>` checks a `npm pack` tarball without rebuilding: contents, the env check above against the unpacked `dist/`, `publint` and `@arethetypeswrong/cli` (pinned in `scripts/ci/pack-tools`), then a scratch ESM `import` + CJS `require`. CI runs it in `ci.yml` (artifact `sdk-tarball`, 30 days) and in the release `pack` job before attaching the tarball to the GitHub release and staging it on npm as `next`.
- `scripts/postinstall.js` patches `node_modules/domjson/dist/domJSON.js` (adds optional chaining for `window.location`, swaps `setImmediate` → `setTimeout`). It runs via the `prepare` script (local `npm install`/`npm ci` and before `npm pack`/`npm publish`), never in consumer installs; if domjson behaviors break, reinstall and re-patch.
- `axios` is a peer dependency (`^1.0.0`) — host app must provide it.
- Browser polyfills (assert, browserify-zlib, os, path, stream, url, process) are wired through webpack for browser builds.

## 6. Conventions

- **Code style**: Prettier + ESLint (`eslint-plugin-prettier`) over the whole tree (Prettier) and `src/`, `test/`, `scripts/` (ESLint). 4-space indentation in code; 2 in YAML and JSON. No comments unless they explain non-obvious logic — prefer self-documenting code. Config: `.prettierrc.js` and `.prettierignore` (Prettier), `.eslintrc.js` (ESLint), `tsconfig.json` (TypeScript; the build uses `tsconfig.build.json`).
- **Naming**: file names are camelCase (`apiClient.ts`, `trackingService.ts`); a file whose main export is a class or a PascalCase object is PascalCase and named after it (`AuthManager.ts`, `AppConfig.ts`). Redux slices are `<domain>Slice.ts`; a test is `<module>.test.ts` in the `__tests__/` beside it. Classes, interfaces and types are PascalCase with no `I` prefix; functions and variables are camelCase; module constants are UPPER_SNAKE_CASE (`DEFAULT_ENVIRONMENT`). Older exceptions stay as they are: `util/error/error-log.ts`, and PascalCase files that export functions (`RecordService.ts`, `SearchService.ts`, `StepEditingService.ts`, `StepEditingWorkflow.ts`, `UserVote.ts`, `KeycloakStore.ts`); new files follow the rule.
- **TypeScript**: `strict: true`. Prefer interfaces; `allowJs` is on, so some `.js` exists. Avoid `any` except at deliberate boundaries (DOM/extension interop, e.g. `(window as any)`).
- **Testing**: unit tests colocated in `src/**/__tests__/*.test.ts` (see Testing Conventions).
- **Redux**: per-domain slices in `src/store/slices/`, exported barrel `index.ts`, colocated selectors. Async via redux-thunk. Slice reducers stay pure: `recording`, `editableStepForm`, `flow` and `validation` persist through `store/middleware/storageMiddleware` (`PERSISTED_SLICE_STORAGE_KEYS`), and slices read their start state with `loadFromStorage` (`util/storage/storageHelper.ts`) or `StorageUtil` ([ADR 0005](docs/adr/0005-redux-store-and-storage-middleware.md)). `editingSlice` is `@deprecated` and unmounted from `store`.
- **Services**: `RecordService` and `StepEditingService` export standalone functions (not classes) re-exported from `services/index.ts`; aliased names avoid collisions with Redux action names (e.g. `updateStepNameService`, `updateCustomMetadataService`). `RecordService` has no DOM/window access and re-exports `startRecording`/`cancelRecording` from `util/recording/recordingLifecycle`.
- **Acyclic module boundaries**: internal modules import from leaf files instead of root or directory barrels (`../util`, `../services`, `./index`) to avoid circular dependencies ([ADR 0006](docs/adr/0006-acyclic-module-boundaries.md)). The `util/user/` session chain ends in `sessionCoordinator`.
- **Event handling**: DOM-level event emitter pattern in `util/node/events` — central trigger for node interactions.
- **i18n**: all UI strings go through `translate` (from `util/translate/translation`), never hardcoded.

## 7. Gotchas & Footguns

- **Browser-only code**: `src/index.ts` guards `window`/`global`, but many utils assume a DOM. Run code paths through jest/jsdom tests; Node-only execution will crash.
- **`RecordService` gating flags**: recording behavior is gated by config flags (`enableRecording`, `enableSlowReplay`, `enableNodeTypeSelection`). A flag being off is the usual cause of "missing" behavior — check the constants/config before assuming a bug.
- **Circular references**: `util/node/removeCircularReference` strips circular structures before serialization; payloads that fail `JSON.stringify` usually bypassed this.
- **Click-node matching**: `checkNode`/`isClickableNode`/`processDistanceOfNodes` implement the core "did the user click the right element" logic. Small changes ripple into recording validation and playback — test `searchNodes`/`recordSequence` thoroughly.
- **Redux singleton**: `src/store` is a single global store instance; consumers interact via `DigitalAssistantCore.dispatch/getState/getSliceState`, not by creating new stores.
- **domjson patch**: after `npm install`, the `prepare` script rewrites `node_modules/domjson` in place. Re-running install without the patch breaks DOM snapshotting.
- **ESM-only deps**: `parse-domain` and `winston` are mocked in `test/setup.ts` because they break Jest's CommonJS runtime — keep those mocks intact when touching tests.
- **`dist/` is untracked**: build output is gitignored and generated in CI (`npm run build`); never commit it. Rebuild locally to verify the bundle compiles.
- **Three distribution channels & long-lived compatibility** (workspace [ADR 0003](https://github.com/Digital-Assistant/udan-workspace/blob/dev/docs/adr/0003-distribution-channels-and-release-decoupling.md), Server [`client-contract.md`](https://github.com/Digital-Assistant/Digital-Assistant-Server/blob/dev/docs/api/client-contract.md)): the SDK reaches users (1) embedded in the Client browser extension (days to weeks of per-store rollout lag across Chrome and planned Firefox/Edge/Safari stores), (2) embedded in the UDAN-hosted Client `<script>` bundle (host pages load the latest built Client, updating all host pages at once), and (3) pinned directly from npm by host apps (**indefinitely** — UDAN cannot force upgrades). Treat both the public npm API and Server wire behavior as long-lived contracts under the written support window; follow tolerant-reader rules on Server responses.

## 8. Security

- Never edit, skip or delete a test in `src/**/__tests__/` or the shared setup in `test/` to make a failing test pass; change a test only together with the code change that needs it. This covers every `*.test.ts` and `*.spec.ts` file.
- Never log, print, or commit secrets: `.env`, `local.env`, API keys, access tokens, session keys, or Keycloak credentials.
- All `environments/*.env` files and the root `.env` are gitignored; `environments/local.env.example` is the only committed env file and must contain no real values.
- **Rotate credentials that were previously committed** (the old `environments/local.env` is in git history). Untracking a file does not remove it from history, so exposed values must be rotated.
- **Build-time leakage**: `process.env.*` values referenced in `src/` are inlined into the browser bundle by dotenv-webpack. Treat every value in `environments/*.env` (and every CI-provided value) as public. The env schema holds public keys only; secret keys (`keycloakClientSecret`, `profanityKey`, `googleTranslateApiKey`, `googleAnalyticsSecretKey`) are not referenced in `src/`, not mapped in workflows, and `check-build-env.mjs` fails the build if one has a value. `CustomConfig.clientSecret` is optional and deprecated: the token request body carries it only when set, with one console warning. Never put a value in a build env or an example.
- A root `.env`, if you create one, is git-ignored: never add it to `package.json` `files` or the webpack bundle. Verify no secrets are bundled into `dist/`.
- Auth flows (Keycloak, `jwt-decode`, `AuthManager`) carry bearer tokens through `apiClient` interceptors. Interceptor logic (401 handling, logout) is security-sensitive — changes require review.
- Sanitize user-generated content: recording payloads and step metadata are validated (profanity check via `profanityCheck`) before persistence. Preserve that boundary.

## 9. Workflow

Standard change loop:

1. Locate code with graph tools (`search_graph` → `trace_path` inbound to size the blast radius).
2. Implement the change following section 6 conventions.
3. Run `npm run check` (format + typecheck + tests); fix any regressions.
4. Add/update colocated unit tests; run `npm test` (targeted: `npm test -- path/to/__tests__`).

   Run a single test or a single file:

   ```bash
   npx jest -t '<test name>'                            # one test by name
   npx jest src/config/__tests__/environment.test.ts    # one test file
   ```

5. Run `npm run build` to confirm the bundle compiles, then run `npm run api:check`, `npm run test:contract`, and `npm run test:browser` (update the API reports in `etc/` with `npm run api:update` when public exports intentionally change).
6. Public API changes ship through the release pipeline — `dist/` is built in CI and never committed (see § 7).

**Verify an SDK change in the Client before any release** (stages LOCAL, TEST and PROD: [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md), "LOCAL, TEST and PROD"):

- (a) Run `npm start` here (watch build) and, in the Client checkout, `UDAN_SDK_PATH=<path to this checkout> npm start`. The alias works in development builds only.
- (b) Use the CI artifact `sdk-tarball`: from the workspace run `./udan sdk try --run <id>` or `./udan sdk try --pr <n>`, and `./udan sdk reset` to go back.
- (c) For TEST, stage an npm `-dev.` prerelease with tag `dev` (see § 11, Release lifecycle) and pin it in a Client pull request.

Definition of done: when a change alters a public interface, observable behaviour, the architecture or a decision, update the affected documentation (`docs/`, `USAGE.md`, this file) and the decision records in `docs/adr/` in the same change set.

The agentic-readiness state is `docs/agentic-readiness/digital-assistant-sdk-agentic-readiness-STATE.md`: check it when you change tooling, CI, docs or this file. Skipped findings in it are final.

Docs: follow `docs/STYLE_GUIDE.md`; decisions of record are in `docs/adr/` (rules: `docs/ADR_POLICY.md`); the architecture map is `docs/architecture/overview.md`; the index is `docs/README.md`.

## 10. Testing Conventions

- **Discovery**: `testMatch` = `**/src/**/__tests__/**/*.[jt]s?(x)` and `**/src/**/?(*.)+(spec|test).[jt]s?(x)`. Tests live next to the code they cover, inside `__tests__/`.
- **Environment**: `testEnvironment: '<rootDir>/test/jsdom-environment.js'` (custom jsdom environment in `jest.config.ts`). DOM APIs (`window`, `document`, `Element`) are available but minimal — polyfill in tests when needed.
- **Setup**: `test/setup.ts` runs before all suites. It globally mocks `winston` (prevents ESM/CJS parsing errors + keeps output clean) and `parse-domain` (ESM-only), seeds `window.UDAGlobalConfig`/`udaSpecialNodes`, and polyfills `Element.prototype.scrollTo`. Do not remove these mocks — they are load-bearing.
- **External mocks**: `__mocks__/sweetalert2.ts` stubs browser alert UI for tests.
- **Mocking libraries**: use `axios-mock-adapter` for `apiClient`/axios HTTP, `redux-mock-store` for testing thunks and slice flows without a real store.
- **Pattern**: one `describe` block per unit, focused `it` cases with arrange/act/assert; export-only functions (RecordService, StepEditingService) are tested via their public names — use the aliased exports where they differ from action names.
- **Coverage**: default off; run `npm run test:coverage` for reports (text/lcov/json/html). The floor is 85% lines.
- **Playback storage and handlers**: `util/playback/playbackStorage.ts` exposes synchronous `readSelectedRecordFromStore` for internal playback callers and `async getSelectedRecordFromStore` for the public API. Each element type has a handler in `src/util/playback/handlers/` with its own test in `handlers/__tests__/`. `matchAction` picks the handler by tag name.
- **Contract and browser tests**: `npm run test:contract` checks the built bundle against `test/contract/openapi.yaml`, including unknown and omitted optional Server fields. `npm run test:browser` runs the built bundle in Playwright Chromium (needs `npm run build` first). Never skip, delete or weaken an assertion in either suite.

## 11. CI, Commit Conventions & Release Lifecycle

**Commit format:** all commits MUST follow the Conventional Commits specification
(`<type>(<scope>): <description>`). Release Please derives versions and the `CHANGELOG.md`
from these prefixes:

- `feat:` → MINOR bump
- `fix:` → PATCH bump
- `feat!:` / `fix!:` → MAJOR bump (breaking change)
- `chore:`, `docs:`, `test:`, `refactor:` → no bump, still recorded

Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert` (no `style`).
One rule checks them in three places: the PR title (`pr-title.yml`), each commit locally (lefthook
`commit-msg`, `commitlint.config.mjs`) and each pushed commit in CI (`Commit Subjects`). Change the
type list in `pr-title.yml` and `commitlint.config.mjs` together.

**Local hooks (lefthook, `lefthook.yml`):** `npm install` installs them; run `npx lefthook install` if a
clone has none. `pre-commit` refuses a commit on `dev` or `main`, and checks the staged files with
Prettier, gitleaks and (for `.github/` YAML) `npm run lint:workflows`. `commit-msg` runs commitlint.
Install gitleaks, actionlint and zizmor at the versions pinned in `ci.yml` `env` to get those checks
locally; a hook skips a missing binary and says so. CI is the gate. Never commit with `--no-verify`:
fix what the hook reports.

**Branch strategy** (`feature → dev → main`):

- All work happens on feature branches and is PR'd into `dev`. Never commit directly to `dev` or `main`.
- `dev` is the integration branch — all feature/fix work lands here first.
- `main` is production and contains only released code; it accepts PRs **only from `dev`** (plus automated `release-please--*` release PRs).
- `build:qa` is an environment build target only; there is no `qa` branch.
- Source-branch rules are enforced by `.github/workflows/enforce-dev-base.yml` (`Check source branch`).
- `main` and `dev` are protected by repository rulesets — changes arrive only via PR (no direct pushes, no force-push, no deletion).
- An agent may commit, push its branch, open a pull request, and merge a pull request (`gh pr merge`) only after taking explicit permission from the owner (and confirming `CI Gate` is green and the branch is up to date); never push directly to `dev` or `main`, tag, or publish a release without explicit owner approval.
- A move to trunk-based development is planned (see `RELEASE_PROCESS.md` → Future Plans).

**Gate status** (all gates are blocking in CI). `ci.yml` runs on Ubuntu and ends in a single `CI Gate` job — the required status check in the rulesets. Docs-only changes (`*.md`, `artefacts/**`, `LICENSE`, `CHANGELOG.md`) skip `verify`; the audit runs only when `package.json`/lockfile change (and on pushes to `main` and weekly). macOS/Windows run weekly and non-blocking via `cross-os.yml`.

| Gate | Workflow job | Status |
|---|---|---|
| `npm run typecheck` | CI / `verify` | **Blocking** |
| `npm run format:check` | CI / `verify` | **Blocking** |
| `npm run lint` | CI / `verify` | **Blocking** (legacy debt reported as warnings) |
| `npm run api:check` | CI / `verify` | **Blocking** (public API matches the two reports in `etc/`) |
| `npm test` | CI / `verify` | **Blocking** |
| `npm run test:browser` | CI / `browser-tests` | **Blocking** |
| `npm run test:contract` | CI / `contract-tests` | **Blocking** |
| `npm run build` | CI / `verify` (after `env:generate`) | **Blocking** |
| `check-build-env.mjs` | CI / `verify` (after build); Release / `pack` (before pack) | **Blocking** for secrets; empty PROD URLs block PRs into `main`, pushes to `main` and publish, warn elsewhere |
| `scripts/ci/pack-check.sh` | CI / `pack` (artifact `sdk-tarball`); Release / `pack` (before attach and stage) | **Blocking**; same URL strictness as `check-build-env.mjs` |
| Client tests on the PR tarball | `consumer-compat.yml` | Runs on PRs to `dev` and `main` (plus weekly and manual): the Client tests run against the PR's tarball |
| `npm run security` | CI / `audit` (+ weekly Security Audit) | **Blocking** (production deps at `high`; `critical` anywhere) |
| `npm run lint:workflows` | CI / `workflow-lint` | **Blocking** |
| `commitlint` over the pushed commits | CI / `commits` | **Blocking** |

**Quality baseline (no new violations):** today's debt is counted in
`docs/agentic-readiness/digital-assistant-sdk-quality-baseline.json`. The ESLint config
downgrades `no-explicit-any`, `no-unused-vars`, `ban-ts-comment`, `ban-types`,
`no-var-requires`, `no-var` and `prefer-const` to warnings: 284 of them, capped by
`--max-warnings 284` in `lint`, which `format:check` runs. The coverage floor is 85% line
coverage (`coverageThreshold` in `jest.config.ts`), enforced by `test:coverage` in `check` and
CI. A baseline only goes down and a coverage floor only goes up; raising either needs the
owner. When you fix warnings or raise coverage, lower the budget or raise the floor in the
same change.

**Known audit debt:** `npm audit` reports dev-only toolchain advisories (chiefly
`braces`/`micromatch`, which currently have no patched release). The `security` gate
therefore enforces production dependencies at `high` severity plus `critical` anywhere.

**Release lifecycle:** version bumps, changelog generation, GitHub Releases, the
`main` → `dev` back-merge, and npm publishing of `@udan/digital-assistant-sdk` are automated
via `.github/workflows/release-and-sync.yml`: the release tag is built and packed **once**
(`pack` job, `scripts/ci/pack-check.sh`), that tarball is attached to the GitHub release and
staged on npm as **`next`** (Trusted Publishing, maintainer approval on npmjs.com), and
`latest` moves only after a Client TEST pass (`npm dist-tag add ... latest`; rollback is the
same command with the previous version).

**Prerelease path (TEST only):** `gh workflow run release-and-sync.yml --ref dev` stages
`<next-minor>-dev.<run>.<sha7>` on npm with tag **`dev`** in the GitHub environment `npm-prerelease` (any other ref
fails). A maintainer accepts the stage. A prerelease never gets `latest` or `next`, uses its own concurrency group, and a
Client PROD release refuses a prerelease pin, so a real release must replace it. Agents never dispatch it without
owner permission. Steps and owner setup: [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md), "Prereleases for TEST (npm tag
dev)"; decision: [ADR 0007](docs/adr/0007-npm-prerelease-channel.md).

Release Please and the back-merge job open PRs with a GitHub App token
(`vars.RELEASE_APP_ID`, `secrets.RELEASE_APP_PRIVATE_KEY`) so CI runs on them. Merge method into `dev` is squash (ruleset `Protect dev branch`, since 2026-11-02; PR title becomes the commit), `dev` to `main` is a merge commit; default branch is `dev` (since 2026-11-11). Dependabot is security-only for npm and GitHub Actions (lessons in `RELEASE_PROCESS.md`, "Merge method and Dependabot"). **See `RELEASE_PROCESS.md` for the full step-by-step
release lifecycle, ruleset setup, branch hygiene, and the security/rotation notes.**

## 12. How to write for people

These rules apply to chat replies, plans, reports, commit messages, pull request descriptions and docs. The full docs rules are in `docs/STYLE_GUIDE.md`.

- **The reader:** write for a new engineer who does not know this SDK or its terms.
- **Bottom line first:** put the answer, the result or the decision you need in the first two lines.
- **Plain language:** short sentences (at most 25 words), active voice, one term per meaning.
- **Reports:** a status report says what is done, what is not done, what is blocked and what comes next. A done report and a pull request description say what changed, how it was checked and what was not done.
- **Decisions:** give the context, two to four options with pros and cons, your recommendation and the default.
