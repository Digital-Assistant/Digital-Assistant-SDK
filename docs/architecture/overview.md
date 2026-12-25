# Architecture overview

`@udan/digital-assistant-sdk` is one TypeScript package that runs in the browser. It records and replays user
actions on a page, keeps its state in one Redux store, and calls a Keycloak-protected backend. This page is the map;
[`AGENTS.md`](../../AGENTS.md) section 4 lists each folder's modules.

## Components

The repository declares one component: the root `package.json`. There is no workspace and no second app.

| Part | Path | What it does |
|---|---|---|
| Public surface | `src/index.ts` | Exports `DigitalAssistantCore`, configs, the store, slices, services and utils; sets the `UDA*` globals |
| Browser checks | `src/browser-env.ts` | Exports `checkBrowser`, `getBrowserVar` and `checkScreenSize` only; sets no global |
| Configuration | `src/config/` | `AppConfig`, `CustomConfig`, `environment.ts` (TEST or PROD URL resolver), constants, endpoints |
| Services | `src/services/` | `apiClient`, `hostAuthToken`, `AuthManager`, and the record, search, step-editing and translate services |
| State | `src/store/` | One Redux store with slices for flow, recording, editable step form, user, validation and notification, plus `storageMiddleware` |
| Models | `src/models/` | Session types and tolerant-reader types for Server data (`RecordedObjectData`, `RecordingModels`) |
| DOM engine and helpers | `src/util/` | Node matching (`util/node/`), playback, recording, storage, translation |
| Build | `webpack.config.js` | One config, `--env build=<local\|development\|production\|qa>`, output in `dist/` |

## Entry points

- `src/index.ts`: the source entry point of the main public API.
- `src/browser-env.ts`: the source of `@udan/digital-assistant-sdk/browser-env`, a small second bundle
  ([ADR 0009](../adr/0009-browser-env-entry.md)).
- `package.json` `main`, `module`, `types`, `exports` and `typesVersions`: they point into `dist/`, which CI builds
  ([ADR 0004](../adr/0004-dist-built-in-ci.md)).
- Globals for script-tag hosts: `UDAPluginSDK`, `UDAGlobalConfig`, `UDAAuthConfig` and `UDAAuthDataConfig` on
  `globalThis` (`src/index.ts`). [`USAGE.md`](../../USAGE.md) shows a host page.

This diagram shows what the two entry points share. `browser-env` reaches no logger, token, config or store.

```mermaid
flowchart LR
    Main[index.ts] --> Screen[checkScreenSize]
    Screen --> Core[checkScreenSizeCore]
    Screen --> Loggers[remote and console loggers]
    Env[browser-env.ts] --> Core
    Env --> Detect[checkBrowser and detect]
    Env --> Console[console.error]
    Main --> Detect
```

## Data stores

| Store | Where | Holds |
|---|---|---|
| Redux store | `src/store/` | Session, recording, flow and validation state; one instance for the whole SDK |
| Browser storage | `src/util/storage/StorageUtil.ts` | Persisted slice state and the selected recording: extension storage in the extension, `localStorage` in a web page |
| Host token | `src/services/hostAuthToken.ts` | The token from `setAuthToken`, in module state only, never persisted |
| Backend API | Remote, URL from `src/config/environment.ts` | Recordings, search, users and validation |

## A request, end to end

This sequence shows how one user action reaches the backend, and which code picks the token and the URL.

```mermaid
sequenceDiagram
    participant Page as Host page or extension
    participant Core as DigitalAssistantCore
    participant Svc as Service (RecordService, SearchService)
    participant Api as ApiClient interceptor
    participant Env as environment.ts
    participant Back as Backend API
    Page->>Core: UDAPluginSDK(config), setAuthToken(token)
    Page->>Core: user records or searches
    Core->>Svc: call service function
    Svc->>Api: request
    Api->>Api: pick token (host token first, then store)
    Api->>Env: resolve base URL (page key, else TEST or PROD default)
    Api->>Api: check realm and client ID, add UDAN-Realm header
    Api->>Back: HTTPS request with Bearer token
    Back-->>Svc: response
    Svc-->>Core: update Redux store
```

The token order and the SSO rules are in [ADR 0003](../adr/0003-authentication.md). The URL rules are in
[ADR 0001](../adr/0001-public-build-time-config.md).

Search has one exception to the base URL step. With `enableAISearch` on (default `false`), `SearchService` sends the
search to the external LLM search endpoint at `llmUrl` (page key, else the TEST or PROD build default). It joins
address and path with one `/`. With no address, it warns once and uses the standard search on the backend API, with
the permission filter kept. [`USAGE.md`](../../USAGE.md#ai-search) has the host-page rules.

During playback, `util/playback/matchLLMInputToNode` fills recorded fields with the values that the search returned.
It skips a value that is not marked as found, so normal playback handles that step.

## State and persistence

One `storageMiddleware` (`src/store/middleware/storageMiddleware.ts`) persists four slices: `recording`,
`editableStepForm`, `flow` and `validation`. After each action, it reads the slice name from the action type
and saves that slice under its own storage key. It skips `pending` and `rejected` actions.

The slices no longer call `saveStateToStorage` themselves. A slice reads its start state with the load helpers in
`src/util/storage/`. The `editableStepForm` slice replaces the older `editing` slice. The store does not mount
`editingSlice`, and its exports carry `@deprecated` ([ADR 0005](../adr/0005-redux-store-and-storage-middleware.md)).

## Session flow

The user session code in `src/util/user/` forms a one-way chain with no cycle. Each module calls only the next one.

```mermaid
flowchart LR
    Send[UDASendSessionData] --> Auth[UDABindAuthenticatedAccount]
    Auth --> Bind[UDABindAccount]
    Bind --> Coord[sessionCoordinator]
    Coord --> Tab[Browser tab or page event]
```

`sessionCoordinator` builds the `UDA*` session events and delivers them. It sends a message to the active tab in an
extension, and dispatches a DOM event in a web page. It imports no other session module, so the chain cannot loop.

Other modules import from leaf files, not from barrels ([ADR 0006](../adr/0006-acyclic-module-boundaries.md)). For example, `apiClient` imports `util/node/events`, and
`initSpecialNodes` imports `services/SearchService`. Barrel imports caused the old import cycles between services and
utils.

## Recording and playback

```mermaid
flowchart TD
    Rec[RecordService] -->|re-exports| Life[recordingLifecycle]
    Life --> Body[addBodyEvents]
    Match[matchAction] --> Store[playbackStorage]
    Match --> Handlers["handlers: input, button, span, form controls, widgets, default"]
    Handlers --> Next[invokeNextNode]
    Next -->|UDAPlayNext| Play[PlaybackService]
```

- **Recording.** `util/recording/recordingLifecycle.ts` owns `startRecording` and `cancelRecording`. It sets the
  recording flags and attaches the click listeners. `RecordService` re-exports both functions.
- **Playback storage.** `util/playback/playbackStorage.ts` reads the selected recording from storage and marks a step
  as completed. Internal playback callers call synchronous `readSelectedRecordFromStore`, while the public API preserves
  `async getSelectedRecordFromStore`.
- **Playback handlers.** `matchAction` finds the live element, then picks one handler by tag name from
  `util/playback/handlers/`. Each handler shows a tooltip. The button, span, submit and default handlers also click
  the element after the step delay. Input, textarea and select handlers wait for the user.
- **Events.** After a click, `invokeNextNode` triggers `UDAPlayNext` when playback is on. `PlaybackService` listens
  for it.

## Server data models

`src/models/RecordingModels.ts` and `src/models/RecordedObjectData.ts` describe Server data. They follow the
tolerant-reader rule: every field is optional, and an index signature keeps unknown fields. A newer Server never
breaks an older SDK. `test/contract/openapi.yaml` is the reference, and the contract tests check it.

## Tests that cover these parts

| Suite | Command | Covers |
|---|---|---|
| Unit | `npm test` | Modules, handlers, slices, tolerant reader (`src/**/__tests__/`) |
| Contract | `npm run test:contract` | Built bundle against `test/contract/openapi.yaml` |
| Browser | `npm run test:browser` | Built bundle in Chromium: recording, playback handlers, AI search, `UDA*` events |

Both `test:contract` and `test:browser` need `npm run build` first.

## Repository notes

| Path | Note | Tag |
|---|---|---|
| `package-lock.json` (585 KB) | The only tracked file over 512 KB | By design: the npm lockfile |

The tracked tree has no binary files, no minified assets and no catch-all folder over 50 files
(`git ls-files`, 2026-11-11).
