# 0009. Ship the browser and screen checks as a separate entry point

## Context

A consumer such as an extension content script needs only the browser and screen checks. Importing them from the
main entry brings the whole SDK, about 800 KB in a production build. The main entry also sets `UDA*` globals when
it loads.

The screen check logs through [`error-log.ts`](../../src/util/error/error-log.ts). That module imports winston,
the config and the storage code.

## Decision

`@udan/digital-assistant-sdk/browser-env` is a second entry point, [`src/browser-env.ts`](../../src/browser-env.ts).

1. It exports `checkBrowser`, `getBrowserVar` and `checkScreenSize`, and the types of the screen check. It exports
   no function that sets state.
2. It reaches no module that holds a token, session name, config, store or logger. It imports by file path, never
   from a folder index.
3. It is a separate bundle, so a consumer of both entries has two copies of the shared modules. That is harmless for
   these modules only: `util/storage/detect.ts` sets its browser values once at load, and the screen check has no
   state. The new entry has no setter for the one settable flag of `detect.ts`.
4. [`browserEnvImports.test.ts`](../../src/__tests__/browserEnvImports.test.ts) holds the list of allowed imports and
   fails on any other one.
5. The screen check logic is in [`checkScreenSizeCore.ts`](../../src/util/screen/checkScreenSizeCore.ts) and gets its
   logger as a parameter. The main entry passes the SDK loggers. `browser-env` sends errors to `console.error` and
   drops the information messages.
6. `browser-env` sends nothing to the remote error log (`logging/error`). The main entry sends a failed screen check.
7. [`check-browser-env.mjs`](../../scripts/ci/check-browser-env.mjs) checks the built files: size under 20,480
   bytes, no forbidden SDK part, exactly the three functions, and no new `globalThis` key.
   [`pack-check.sh`](../../scripts/ci/pack-check.sh) runs it on the tarball.
8. The entry has its own public API report,
   [`digital-assistant-sdk-browser-env.api.md`](../../etc/digital-assistant-sdk-browser-env.api.md).

## Alternatives Considered

| Alternative | Why it is rejected |
| --- | --- |
| Import the checks from the main entry and rely on tree shaking | The main entry has load-time side effects, and its folder indexes pull in the whole SDK |
| Share one chunk between the two entries | The builds disable code splitting, so that consumers do not get lazy-import problems |
| Use the SDK loggers in `browser-env` | They bring winston, the config and the storage code into the bundle |
| Copy the screen check into the new entry | Two copies of the logic drift apart |

## Consequences

### Positive

- A consumer gets the checks in a file of about 10 KB.
- Loading the entry adds no global.

### Negative / Trade-offs

- A failed screen check in `browser-env` does not reach the remote error log.
- The production build removes every `console` call (`drop_console`). The published bundle therefore logs nothing:
  read `reason` in the result.
- A consumer of both entries loads two copies of the shared modules.
- A new import in the entry needs a review of the allowed list.
