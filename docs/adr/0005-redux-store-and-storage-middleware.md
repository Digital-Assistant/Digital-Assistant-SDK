# 0005. Persist Redux slices through centralized storageMiddleware

## Context

The SDK keeps client state in one Redux store (`src/store/index.ts`). Four slices (`recording`, `editableStepForm`, `flow`, `validation`) persist to browser storage across page loads. Direct storage writes inside reducers mix side effects with state transitions and cause storage keys to drift. Host applications also pin `@udan/digital-assistant-sdk` on npm indefinitely, so removing public exports breaks existing callers.

## Decision

1. Compose `rootReducer` with `combineReducers` in `src/store/index.ts` and infer `RootState` from `ReturnType<typeof rootReducer>`.
2. Keep all slice reducers pure. Each persisted slice reads its initial state through `loadFromStorage` (`src/util/storage/storageHelper.ts`) or `StorageUtil` (`src/util/storage/StorageUtil.ts`) and performs no storage writes inside reducers.
3. Persist slices through one registry inside `src/store/middleware/storageMiddleware.ts` (`PERSISTED_SLICE_STORAGE_KEYS`). After each dispatched action, the middleware reads the slice name from the `action.type` prefix, skips `/pending` and `/rejected` actions, and saves that slice with `StorageUtil.setToStore`.
4. Keep `editingSlice`, `editingReducer`, `EditingStepState`, and its action creators exported from `src/store/slices/editingSlice.ts` and `src/store/slices/index.ts` with `@deprecated` JSDoc tags. Do not mount `editing` in `rootReducer`; new code uses `editableStepFormSlice`.

## Alternatives Considered

| Alternative | Why it is rejected |
| --- | --- |
| Write to storage inside each slice reducer | Couples pure reducers to browser storage and duplicates error handling across slices |
| Delete `editingSlice` exports | Breaks pinned npm consumers whose imports still reference the legacy symbols |
| Infer `RootState` from `store.getState` | Creates a circular type dependency between `src/store/index.ts` and `src/store/middleware/storageMiddleware.ts` |

## Consequences

### Positive

- Slice reducers stay pure and testable without storage mocks.
- One registry in `storageMiddleware.ts` owns every persisted slice key.
- Inferring `RootState` from `rootReducer` breaks the store-middleware type cycle.
- Existing npm consumers compile without import errors.

### Negative / Trade-offs

- Persisted slice names must match their `action.type` prefix in `PERSISTED_SLICE_STORAGE_KEYS`.
- Consumers that read `getState().editing` at runtime fail until they switch to `editableStepForm`.
- Deprecated `editingSlice` exports remain in `etc/digital-assistant-sdk.api.md` until a major release.
- In window contexts, `loadFromStorage` reads `localStorage` while `StorageUtil.setToStore` routes to extension storage when `UDABrowserPlugin` is `true`. Keep `updateBrowserPlugin(false)` in page scripts and enable it only in service workers.
