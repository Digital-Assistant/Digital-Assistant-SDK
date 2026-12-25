jest.mock('../getScreenSize', () => ({
    getScreenSize: jest.fn(() => ({ screen: { width: 1920, height: 1080 } })),
}));

import { checkScreenSizeCore } from '../checkScreenSizeCore';

describe('checkScreenSizeCore', () => {
    const createLogger = () => ({ info: jest.fn(), error: jest.fn() });

    it('sends the resolution messages to the given logger', () => {
        const logger = createLogger();

        checkScreenSizeCore(logger, { devicePixelRatio: 1 });

        expect(logger.info.mock.calls).toEqual([
            ['System given resolution is: 1920x1080'],
            ['Current resolution is: 1920x1080'],
        ]);
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('sends a failed check to the given logger', () => {
        const logger = createLogger();

        checkScreenSizeCore(logger, null);

        expect(logger.error).toHaveBeenCalledWith(
            'Screen size check failed: Window object is not available',
        );
        expect(logger.info).not.toHaveBeenCalled();
    });
});
