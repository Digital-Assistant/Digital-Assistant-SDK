# 0006. Enforce acyclic module boundaries and leaf imports

## Context

Services, user-session helpers, recording helpers, and playback helpers interact across `src/services/` and `src/util/`. Importing root or directory barrels (`../util`, `../services`, `./index`) creates circular dependencies under CommonJS and webpack bundling. Large playback dispatchers and DOM-coupled service files also block isolated unit testing.

## Decision

1. Keep `src/util/user/` a one-way directed acyclic graph: `UDASendSessionData` → `UDABindAuthenticatedAccount` → `UDABindAccount` → `sessionCoordinator`. `src/util/user/sessionCoordinator.ts` builds and delivers `UDA*` session events or extension tab messages and imports no other session module.
2. Import internal modules from leaf files instead of barrel `index.ts` files. For example, `src/services/apiClient.ts` imports `../util/node/events`, and `src/util/node/initSpecialNodes.ts` imports `../../services/SearchService`.
3. Keep `src/services/RecordService.ts` free of DOM and `window` access. `src/util/recording/recordingLifecycle.ts` owns `startRecording` and `cancelRecording`, and `RecordService` re-exports both functions for compatibility.
4. Expose synchronous `readSelectedRecordFromStore` for internal playback callers while preserving the public `async getSelectedRecordFromStore` signature (`src/util/playback/playbackStorage.ts`, re-exported by `src/util/playback/index.ts`).
5. Decompose tag-specific playback dispatch in `src/util/playback/matchAction.ts` into one handler module per element family under `src/util/playback/handlers/` (`inputHandler`, `buttonHandler`, `spanHandler`, `formControlHandler`, `widgetHandler`, `defaultHandler`).

## Alternatives Considered

| Alternative | Why it is rejected |
| --- | --- |
| Import directory barrels across `src/` | Reintroduces initialization cycles between services, user helpers, and DOM helpers |
| Remove `async` from `getSelectedRecordFromStore` | Changes the public `Promise<any>` return type in `etc/digital-assistant-sdk.api.md` |
| Keep all element branches in `matchAction.ts` | Leaves one large branching module that mixes node lookup with per-element tooltip and click logic |

## Consequences

### Positive

- Breaks circular initialization across services, session helpers, and playback modules.
- Keeps `RecordService.ts` runnable without a DOM while preserving public exports.
- Isolates each playback element handler and session step for unit tests.

### Negative / Trade-offs

- Contributors must write leaf import paths inside `src/` instead of importing barrels.
- `RecordService.ts` keeps two pass-through re-exports for compatibility.
