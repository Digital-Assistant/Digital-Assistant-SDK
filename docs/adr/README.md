# Architecture decision records

Each record states one current decision about this SDK. How to add, change or delete one:
[`ADR_POLICY.md`](../ADR_POLICY.md).

| Number | Title | Summary |
|---|---|---|
| [0000](0000-template.md) | Template | The four sections every record has. Copy it for a new record |
| [0001](0001-public-build-time-config.md) | Keep build-time configuration public | The env schema holds public keys only; values are inlined into the bundle; TEST or PROD is picked at runtime |
| [0002](0002-branch-and-release-model.md) | Squash into dev, merge dev into main, release with release-please | `dev` is the default branch; `main` takes promotions; one tarball is staged on npm `next` |
| [0003](0003-authentication.md) | Authenticate with Keycloak or a host-provided token | A token from `setAuthToken` beats every stored token; Keycloak SSO is opt-in |
| [0004](0004-dist-built-in-ci.md) | Build `dist/` in CI only | `dist/` is never committed; each release packs one tarball and checks it |
| [0005](0005-redux-store-and-storage-middleware.md) | Persist Redux slices through centralized storageMiddleware | Pure reducers persist via `storageMiddleware`; `editingSlice` stays exported as `@deprecated` |
| [0006](0006-acyclic-module-boundaries.md) | Enforce acyclic module boundaries and leaf imports | Leaf imports, `sessionCoordinator` DAG, `recordingLifecycle` separation, and `playback/handlers/` |
| [0007](0007-npm-prerelease-channel.md) | Publish dev prereleases to npm under the dev tag | A dispatch from `dev` stages `<next-minor>-dev.<run>.<sha7>` as tag `dev` in environment `npm-prerelease`; the Client PROD guard refuses it |
| [0008](0008-playback-element-matching-and-ambiguity-policy.md) | Match playback elements strictly and stop on ambiguity | Five-tier playback resolution, additive root v2 locator with privacy-safe `rowTextHash`, and Option A stop-on-ambiguity spatial ranking |
| [0009](0009-browser-env-entry.md) | Ship the browser and screen checks as a separate entry point | `./browser-env` reaches no logger, token, config or store, and does not send a failed screen check to the remote error log |
