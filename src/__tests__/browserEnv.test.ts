jest.mock('../util/error/error-log', () => ({
    UDAConsoleLogger: { info: jest.fn() },
    UDAErrorLogger: { error: jest.fn() },
}));

import * as browserEnv from '../browser-env';
import { UDAErrorLogger } from '../util/error/error-log';
import { checkScreenSize as mainCheckScreenSize } from '../util/screen/checkScreenSize';

describe('browser-env entry', () => {
    let consoleError: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        consoleError = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('exports the three functions and nothing else', () => {
        expect(Object.keys(browserEnv).sort()).toEqual([
            'checkBrowser',
            'checkScreenSize',
            'getBrowserVar',
        ]);
    });

    it.each([
        ['no window', null, 'Window object is not available'],
        // jsdom reports a 0x0 screen.
        [
            'an unusable screen',
            { devicePixelRatio: 1 },
            'Invalid resolution values',
        ],
    ])(
        'returns the main result and logs to the console for %s',
        (_label, win, reason) => {
            const expected = mainCheckScreenSize(win);
            expect(consoleError).not.toHaveBeenCalled();

            const result = browserEnv.checkScreenSize(win);

            expect(result).toEqual(expected);
            expect(result.reason).toBe(reason);
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(consoleError).toHaveBeenCalledWith(
                `Screen size check failed: ${reason}`,
            );
            // Only the call of the main function reaches the SDK logger.
            expect(UDAErrorLogger.error).toHaveBeenCalledTimes(1);
        },
    );
});
