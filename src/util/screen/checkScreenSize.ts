import {
    checkScreenSizeCore,
    type CheckScreenSizeOptions,
    type CheckScreenSizeResult,
    type ScreenCheckLogger,
    type ScreenWindow,
} from './checkScreenSizeCore';
import { UDAConsoleLogger, UDAErrorLogger } from '../error/error-log';

export type {
    CheckScreenSizeOptions,
    CheckScreenSizeResult,
    ScreenResolutionInfo,
    ScreenWindow,
} from './checkScreenSizeCore';

const logger: ScreenCheckLogger = {
    info: (message) => UDAConsoleLogger.info(message),
    error: (message) => UDAErrorLogger.error(message),
};

/**
 * Checks the screen size and determines plugin compatibility and alert status.
 *
 * Minimum requirements: 1280x720 effective resolution.
 * Optimal requirements: 1920x1080 effective resolution at 100% scale (dpr ~ 1).
 */
export const checkScreenSize = (
    win: ScreenWindow | null = typeof window !== 'undefined' ? window : null,
    options?: CheckScreenSizeOptions,
): CheckScreenSizeResult => checkScreenSizeCore(logger, win, options);
