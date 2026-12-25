/**
 * @file The `@udan/digital-assistant-sdk/browser-env` entry: browser and screen
 * checks without the rest of the SDK.
 *
 * It is a separate bundle, so it must not reach a module that holds a token,
 * session name, config, store or logger. Import by file path, never from a
 * folder index. See docs/adr/0009-browser-env-entry.md.
 */
import {
    checkScreenSizeCore,
    type CheckScreenSizeOptions,
    type CheckScreenSizeResult,
    type ScreenCheckLogger,
    type ScreenWindow,
} from './util/screen/checkScreenSizeCore';

export { checkBrowser } from './util/browser/checkBrowser';
export { getBrowserVar } from './util/storage/detect';
export type {
    CheckScreenSizeOptions,
    CheckScreenSizeResult,
    ScreenResolutionInfo,
    ScreenWindow,
} from './util/screen/checkScreenSizeCore';

// The global `window`, typed with only what the check reads. The compiler checks
// this file before `index.ts`, and using the DOM type of `window` here reorders a
// union in the public API report of the main entry.
declare const window: ScreenWindow | undefined;

const logger: ScreenCheckLogger = {
    // The info messages of the main entry print nothing (level 0).
    info: () => undefined,
    error: (message) => console.error(message),
};

/**
 * Checks the screen size and determines plugin compatibility and alert status.
 *
 * The same check as `checkScreenSize` of the main entry. A failure goes to
 * `console.error` only, not to the remote error log.
 */
export const checkScreenSize = (
    win: ScreenWindow | null = typeof window !== 'undefined' ? window : null,
    options?: CheckScreenSizeOptions,
): CheckScreenSizeResult => checkScreenSizeCore(logger, win, options);
