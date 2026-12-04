// Mock dependencies
jest.mock('../getScreenSize', () => ({
    getScreenSize: jest.fn(),
}));
jest.mock('../../error/error-log', () => ({
    UDAConsoleLogger: {
        info: jest.fn(),
    },
    UDAErrorLogger: {
        error: jest.fn(),
    },
}));

import {
    checkScreenSize,
    type CheckScreenSizeResult,
    type ScreenWindow,
} from '../checkScreenSize';
import { getScreenSize } from '../getScreenSize';
import { UDAErrorLogger } from '../../error/error-log';

const NULL_RESOLUTION = {
    rawWidth: null,
    rawHeight: null,
    devicePixelRatio: null,
    scalePercent: null,
    effectiveWidth: null,
    effectiveHeight: null,
};

describe('checkScreenSize', () => {
    const mockWindow = (
        width: unknown,
        height: unknown,
        devicePixelRatio: number,
        alert?: (message?: string) => void,
    ): ScreenWindow => {
        (getScreenSize as jest.Mock).mockReturnValue({
            screen: { width, height },
        });
        return alert ? { devicePixelRatio, alert } : { devicePixelRatio };
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should enable plugin and not show alert for optimal 1920x1080 at 100% scale', () => {
        const result = checkScreenSize(mockWindow(1920, 1080, 1));
        expect(result).toEqual({
            enablePluginForScreen: true,
            showScreenAlert: false,
            resolution: {
                rawWidth: 1920,
                rawHeight: 1080,
                devicePixelRatio: 1,
                scalePercent: 100,
                effectiveWidth: 1920,
                effectiveHeight: 1080,
            },
            message: null,
        });
    });

    it('should treat DPR within 0.01 tolerance of 1 as optimal', () => {
        const result = checkScreenSize(mockWindow(1920, 1080, 1.004));
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(false);
        expect(result.message).toBeNull();
        expect(result.resolution.scalePercent).toBe(100);
    });

    it('should enable plugin and show alert for sub-optimal resolution at 100% scale', () => {
        const result = checkScreenSize(mockWindow(1366, 768, 1));
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(true);
        expect(result.resolution).toEqual({
            rawWidth: 1366,
            rawHeight: 768,
            devicePixelRatio: 1,
            scalePercent: 100,
            effectiveWidth: 1366,
            effectiveHeight: 768,
        });
        expect(result.message).toContain('1366x768');
        expect(result.message).toContain('100%');
        expect(result.message).toContain('1280x720');
        expect(result.message).toContain('1920x1080');
    });

    it('should enable plugin and show alert for minimum boundary 1280x720 at 100%', () => {
        const result = checkScreenSize(mockWindow(1280, 720, 1));
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(true);
        expect(result.message).toContain('1280x720');
        expect(result.message).toContain('100%');
    });

    it('should enable plugin and show alert when zoomed in (125% on 1920x1080)', () => {
        const result = checkScreenSize(mockWindow(1920, 1080, 1.25));
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(true);
        expect(result.resolution).toEqual({
            rawWidth: 1920,
            rawHeight: 1080,
            devicePixelRatio: 1.25,
            scalePercent: 125,
            effectiveWidth: 2400,
            effectiveHeight: 1350,
        });
        expect(result.message).toContain('1920x1080');
        expect(result.message).toContain('125%');
        expect(result.message).toContain('2400x1350');
        expect(result.message).toContain('1280x720');
        expect(result.message).toContain('1920x1080 at 100%');
    });

    it('should enable plugin and show alert when zoomed in (150% on 1920x1080)', () => {
        const result = checkScreenSize(mockWindow(1920, 1080, 1.5));
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(true);
        expect(result.resolution.scalePercent).toBe(150);
        expect(result.resolution.effectiveWidth).toBe(2880);
        expect(result.resolution.effectiveHeight).toBe(1620);
        expect(result.message).toContain('150%');
        expect(result.message).toContain('2880x1620');
    });

    it('should disable plugin and show alert when zoomed out below minimum', () => {
        const result = checkScreenSize(mockWindow(1920, 1080, 0.5));
        expect(result.enablePluginForScreen).toBe(false);
        expect(result.showScreenAlert).toBe(true);
        expect(result.resolution).toEqual({
            rawWidth: 1920,
            rawHeight: 1080,
            devicePixelRatio: 0.5,
            scalePercent: 50,
            effectiveWidth: 960,
            effectiveHeight: 540,
        });
        expect(result.message).toContain('1920x1080');
        expect(result.message).toContain('50%');
        expect(result.message).toContain('960x540');
        expect(result.message).toContain('1280x720');
        expect(result.message).toContain('1920x1080');
    });

    it('should disable plugin for resolution below minimum height', () => {
        const result = checkScreenSize(mockWindow(1300, 700, 1));
        expect(result.enablePluginForScreen).toBe(false);
        expect(result.showScreenAlert).toBe(true);
        expect(result.message).toContain('1300x700');
        expect(result.message).toContain('100%');
        expect(result.message).toContain('1280x720');
    });

    it('should disable plugin for resolution below minimum width', () => {
        const result = checkScreenSize(mockWindow(1200, 800, 1));
        expect(result.enablePluginForScreen).toBe(false);
        expect(result.showScreenAlert).toBe(true);
        expect(result.message).toContain('1200x800');
        expect(result.message).toContain('1280x720');
    });

    it('should return safe defaults with reason and null resolution if window is null', () => {
        const result = checkScreenSize(null);
        expect(result).toEqual({
            enablePluginForScreen: false,
            showScreenAlert: true,
            resolution: NULL_RESOLUTION,
            reason: 'Window object is not available',
            message: expect.stringContaining('Window object is not available'),
        });
        expect(UDAErrorLogger.error).toHaveBeenCalledWith(
            'Screen size check failed: Window object is not available',
        );
    });

    it('should return safe defaults for missing screen object', () => {
        (getScreenSize as jest.Mock).mockReturnValue(null);
        const result = checkScreenSize({ devicePixelRatio: 1 });
        expect(result.enablePluginForScreen).toBe(false);
        expect(result.showScreenAlert).toBe(true);
        expect(result.resolution).toEqual(NULL_RESOLUTION);
        expect(result.reason).toBe('Invalid screen size object');
        expect(result.message).toContain('Invalid screen size object');
        expect(UDAErrorLogger.error).toHaveBeenCalledWith(
            'Screen size check failed: Invalid screen size object',
        );
    });

    it.each([
        ['zero', 0, 0],
        ['negative', -1920, 1080],
        ['NaN', Number.NaN, 1080],
        ['Infinity', Number.POSITIVE_INFINITY, 1080],
        ['non-numeric', 'invalid', '1080'],
    ])(
        'should return safe defaults for %s resolution values',
        (_label, width, height) => {
            const result = checkScreenSize(mockWindow(width, height, 1));
            expect(result.enablePluginForScreen).toBe(false);
            expect(result.showScreenAlert).toBe(true);
            expect(result.resolution).toEqual(NULL_RESOLUTION);
            expect(result.reason).toBe('Invalid resolution values');
            expect(result.message).toContain('Invalid resolution values');
            expect(UDAErrorLogger.error).toHaveBeenCalledWith(
                'Screen size check failed: Invalid resolution values',
            );
        },
    );

    it.each([
        ['zero', 0],
        ['negative', -1],
        ['NaN', Number.NaN],
        ['Infinity', Number.POSITIVE_INFINITY],
    ])(
        'should return safe defaults for %s device pixel ratio',
        (_label, dpr) => {
            const result = checkScreenSize(mockWindow(1920, 1080, dpr));
            expect(result.enablePluginForScreen).toBe(false);
            expect(result.showScreenAlert).toBe(true);
            expect(result.resolution).toEqual(NULL_RESOLUTION);
            expect(result.reason).toBe('Invalid device pixel ratio');
            expect(result.message).toContain('Invalid device pixel ratio');
            expect(UDAErrorLogger.error).toHaveBeenCalledWith(
                'Screen size check failed: Invalid device pixel ratio',
            );
        },
    );

    it('should be headless by default with no UI side effects', () => {
        const alertSpy = jest.fn();
        const result = checkScreenSize(mockWindow(1300, 800, 1, alertSpy));
        expect(result.showScreenAlert).toBe(true);
        expect(alertSpy).not.toHaveBeenCalled();
    });

    it('should invoke options.onAlert when alert is needed and skip when optimal', () => {
        const onAlert = jest.fn<void, [CheckScreenSizeResult]>();

        checkScreenSize(mockWindow(1920, 1080, 1), { onAlert });
        expect(onAlert).not.toHaveBeenCalled();

        const subOptimalResult = checkScreenSize(mockWindow(1366, 768, 1), {
            onAlert,
        });
        expect(onAlert).toHaveBeenCalledTimes(1);
        expect(onAlert).toHaveBeenCalledWith(subOptimalResult);
    });

    it('should catch and log errors thrown by options.onAlert without crashing', () => {
        const onAlert = jest.fn(() => {
            throw new Error('Callback exploded');
        });

        const result = checkScreenSize(mockWindow(1366, 768, 1), { onAlert });
        expect(onAlert).toHaveBeenCalledTimes(1);
        expect(result.enablePluginForScreen).toBe(true);
        expect(result.showScreenAlert).toBe(true);
        expect(UDAErrorLogger.error).toHaveBeenCalledWith(
            'Screen size onAlert callback failed: Callback exploded',
        );
    });

    it('should invoke options.onAlert on error results', () => {
        const onAlert = jest.fn<void, [CheckScreenSizeResult]>();
        const result = checkScreenSize(null, { onAlert });
        expect(onAlert).toHaveBeenCalledTimes(1);
        expect(onAlert).toHaveBeenCalledWith(result);
    });

    it('should invoke win.alert when options.showDefaultAlert is true', () => {
        const alertSpy = jest.fn();

        checkScreenSize(mockWindow(1920, 1080, 1, alertSpy), {
            showDefaultAlert: true,
        });
        expect(alertSpy).not.toHaveBeenCalled();

        const result = checkScreenSize(mockWindow(1200, 700, 1, alertSpy), {
            showDefaultAlert: true,
        });
        expect(alertSpy).toHaveBeenCalledTimes(1);
        expect(alertSpy).toHaveBeenCalledWith(result.message);
    });

    it('should catch errors thrown by win.alert when options.showDefaultAlert is true', () => {
        const alertSpy = jest.fn(() => {
            throw new Error('Alert blocked');
        });

        const result = checkScreenSize(mockWindow(1200, 700, 1, alertSpy), {
            showDefaultAlert: true,
        });
        expect(alertSpy).toHaveBeenCalledTimes(1);
        expect(result.enablePluginForScreen).toBe(false);
        expect(UDAErrorLogger.error).toHaveBeenCalledWith(
            'Screen size default alert failed: Alert blocked',
        );
    });
});
