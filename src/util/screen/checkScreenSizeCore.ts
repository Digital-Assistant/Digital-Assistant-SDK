import { getScreenSize } from './getScreenSize';

const MIN_WIDTH = 1280;
const MIN_HEIGHT = 720;
const OPTIMAL_WIDTH = 1920;
const OPTIMAL_HEIGHT = 1080;
const SCALE_TOLERANCE = 0.01;

/** The logger is a parameter, so this module does not import the SDK loggers. */
export interface ScreenCheckLogger {
    info: (message: string) => void;
    error: (message: string) => void;
}

export type ScreenWindow = Pick<Window, 'devicePixelRatio'> & {
    alert?: (message?: string) => void;
};

export interface ScreenResolutionInfo {
    rawWidth: number | null;
    rawHeight: number | null;
    devicePixelRatio: number | null;
    scalePercent: number | null;
    effectiveWidth: number | null;
    effectiveHeight: number | null;
}

export interface CheckScreenSizeResult {
    enablePluginForScreen: boolean;
    showScreenAlert: boolean;
    resolution: ScreenResolutionInfo;
    message: string | null;
    reason?: string;
}

export interface CheckScreenSizeOptions {
    onAlert?: (result: CheckScreenSizeResult) => void;
    showDefaultAlert?: boolean;
}

const NULL_RESOLUTION: ScreenResolutionInfo = {
    rawWidth: null,
    rawHeight: null,
    devicePixelRatio: null,
    scalePercent: null,
    effectiveWidth: null,
    effectiveHeight: null,
};

const formatScreenMessage = (
    enablePluginForScreen: boolean,
    resolution: {
        rawWidth: number;
        rawHeight: number;
        scalePercent: number;
        effectiveWidth: number;
        effectiveHeight: number;
    },
): string => {
    const {
        rawWidth,
        rawHeight,
        scalePercent,
        effectiveWidth,
        effectiveHeight,
    } = resolution;
    const roundedEffectiveWidth = Math.round(effectiveWidth);
    const roundedEffectiveHeight = Math.round(effectiveHeight);
    const prefix = enablePluginForScreen
        ? 'Screen resolution or display scaling is not optimal.'
        : 'Screen resolution is below the minimum supported size.';

    return (
        `${prefix} Detected screen: ${rawWidth}x${rawHeight} at ${scalePercent}% scale ` +
        `(effective: ${roundedEffectiveWidth}x${roundedEffectiveHeight}). ` +
        `Minimum required: ${MIN_WIDTH}x${MIN_HEIGHT}. ` +
        `Optimal: ${OPTIMAL_WIDTH}x${OPTIMAL_HEIGHT} at 100% scale.`
    );
};

const notifyAlert = (
    logger: ScreenCheckLogger,
    result: CheckScreenSizeResult,
    win: ScreenWindow | null,
    options?: CheckScreenSizeOptions,
): void => {
    if (result.enablePluginForScreen && !result.showScreenAlert) {
        return;
    }

    if (typeof options?.onAlert === 'function') {
        try {
            options.onAlert(result);
        } catch (callbackError: unknown) {
            const errorMessage =
                callbackError instanceof Error
                    ? callbackError.message
                    : String(callbackError);
            logger.error(
                `Screen size onAlert callback failed: ${errorMessage}`,
            );
        }
    }

    if (options?.showDefaultAlert === true && result.message) {
        try {
            const alertFn =
                typeof win?.alert === 'function'
                    ? win.alert.bind(win)
                    : typeof window !== 'undefined' &&
                        typeof window.alert === 'function'
                      ? window.alert.bind(window)
                      : null;
            if (alertFn) {
                alertFn(result.message);
            }
        } catch (alertError: unknown) {
            const errorMessage =
                alertError instanceof Error
                    ? alertError.message
                    : String(alertError);
            logger.error(`Screen size default alert failed: ${errorMessage}`);
        }
    }
};

/**
 * The logic of `checkScreenSize`, shared by the main entry and `browser-env`.
 */
export const checkScreenSizeCore = (
    logger: ScreenCheckLogger,
    win: ScreenWindow | null,
    options?: CheckScreenSizeOptions,
): CheckScreenSizeResult => {
    try {
        if (!win) {
            throw new Error('Window object is not available');
        }

        const screenSize = getScreenSize();

        if (!screenSize || !screenSize.screen) {
            throw new Error('Invalid screen size object');
        }

        const rawWidth = screenSize.screen.width;
        const rawHeight = screenSize.screen.height;

        if (
            typeof rawWidth !== 'number' ||
            typeof rawHeight !== 'number' ||
            !Number.isFinite(rawWidth) ||
            !Number.isFinite(rawHeight) ||
            rawWidth <= 0 ||
            rawHeight <= 0
        ) {
            throw new Error('Invalid resolution values');
        }

        const devicePixelRatio = win.devicePixelRatio ?? 1;

        if (
            typeof devicePixelRatio !== 'number' ||
            !Number.isFinite(devicePixelRatio) ||
            devicePixelRatio <= 0
        ) {
            throw new Error('Invalid device pixel ratio');
        }

        const effectiveWidth = rawWidth * devicePixelRatio;
        const effectiveHeight = rawHeight * devicePixelRatio;

        if (
            !Number.isFinite(effectiveWidth) ||
            !Number.isFinite(effectiveHeight)
        ) {
            throw new Error('Invalid resolution values');
        }

        const scalePercent = Math.round(devicePixelRatio * 100);

        const isBelowMinimum =
            effectiveWidth < MIN_WIDTH || effectiveHeight < MIN_HEIGHT;
        const isSubOptimalResolution =
            effectiveWidth < OPTIMAL_WIDTH || effectiveHeight < OPTIMAL_HEIGHT;
        const isNonDefaultScale =
            Math.abs(devicePixelRatio - 1) > SCALE_TOLERANCE;

        let enablePluginForScreen = true;
        let showScreenAlert = false;

        if (isBelowMinimum) {
            enablePluginForScreen = false;
            showScreenAlert = true;
        } else if (isSubOptimalResolution || isNonDefaultScale) {
            enablePluginForScreen = true;
            showScreenAlert = true;
        }

        const resolution: ScreenResolutionInfo = {
            rawWidth,
            rawHeight,
            devicePixelRatio,
            scalePercent,
            effectiveWidth,
            effectiveHeight,
        };

        const message =
            !enablePluginForScreen || showScreenAlert
                ? formatScreenMessage(enablePluginForScreen, {
                      rawWidth,
                      rawHeight,
                      scalePercent,
                      effectiveWidth,
                      effectiveHeight,
                  })
                : null;

        logger.info(`System given resolution is: ${rawWidth}x${rawHeight}`);
        logger.info(
            `Current resolution is: ${effectiveWidth}x${effectiveHeight}`,
        );

        const result: CheckScreenSizeResult = {
            enablePluginForScreen,
            showScreenAlert,
            resolution,
            message,
        };

        notifyAlert(logger, result, win, options);

        return result;
    } catch (error: unknown) {
        const reason =
            error instanceof Error && error.message
                ? error.message
                : String(error);

        logger.error(`Screen size check failed: ${reason}`);

        const result: CheckScreenSizeResult = {
            enablePluginForScreen: false,
            showScreenAlert: true,
            resolution: { ...NULL_RESOLUTION },
            message:
                `Unable to verify screen resolution (${reason}). ` +
                `Minimum required: ${MIN_WIDTH}x${MIN_HEIGHT}. ` +
                `Optimal: ${OPTIMAL_WIDTH}x${OPTIMAL_HEIGHT} at 100% scale.`,
            reason,
        };

        notifyAlert(logger, result, win, options);

        return result;
    }
};
