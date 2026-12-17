import { UDAErrorLogger, resolveLogTransportOptions } from '../error-log';
import { StorageUtil } from '../../storage';
import * as winston from 'winston';

// 1. Mock the entire winston module. Jest will automatically mock all its functions.
jest.mock('winston');

// 2. Mock the StorageUtil module.
jest.mock('../../storage', () => ({
    StorageUtil: {
        get: jest.fn(),
    },
}));

describe('UDAErrorLogger', () => {
    // 3. Create mock functions for the logger methods we need to test.
    const mockError = jest.fn();
    const mockLog = jest.fn();

    // 4. Get a reference to the auto-mocked createLogger function.
    const mockCreateLogger = winston.createLogger as jest.Mock;

    beforeEach(() => {
        // 5. Before each test, clear any previous mock usage.
        jest.clearAllMocks();

        // 6. Tell the mocked createLogger what to return for this test run.
        //    This is the key fix: ensure the returned object has the 'error' method.
        mockCreateLogger.mockReturnValue({
            error: mockError,
            log: mockLog,
        });

        // 7. Set up the default mock for StorageUtil for our tests.
        (StorageUtil.get as jest.Mock).mockResolvedValue({
            authData: { id: 'test-user-123' },
        });
    });

    it('should log an error message with a user ID', async () => {
        const errorMessage = 'This is a test error';
        await UDAErrorLogger.error(errorMessage);

        // Assert that our mocks were called correctly
        expect(StorageUtil.get).toHaveBeenCalledWith('udaUserData', true);
        expect(mockCreateLogger).toHaveBeenCalledTimes(1);
        expect(mockError).toHaveBeenCalledTimes(1); // Check the 'error' method
        const expectedMessage = 'UserID: test-user-123 Error: ' + errorMessage;
        expect(mockError).toHaveBeenCalledWith(expectedMessage);
    });

    it('should support legacy lowercase authdata fallback', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue({
            authdata: { id: 'legacy-user-456' },
        });

        await UDAErrorLogger.error('Legacy auth error');

        expect(mockError).toHaveBeenCalledWith(
            'UserID: legacy-user-456 Error: Legacy auth error',
        );
    });

    it('should parse a JSON string returned by StorageUtil.get', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue(
            JSON.stringify({ authData: { id: 'string-user-789' } }),
        );

        await UDAErrorLogger.error('String auth error');

        expect(mockError).toHaveBeenCalledWith(
            'UserID: string-user-789 Error: String auth error',
        );
    });

    it('should fall back gracefully when StorageUtil.get returns malformed JSON string', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue('{invalid-json');

        await UDAErrorLogger.error('Malformed auth string');

        expect(mockError).toHaveBeenCalledWith('Error: Malformed auth string');
    });

    it('should handle cases where user data is not available', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue(null);

        const errorMessage = 'Another test error';
        await UDAErrorLogger.error(errorMessage);

        expect(mockError).toHaveBeenCalledTimes(1);
        const expectedMessage = 'Error: ' + errorMessage;
        expect(mockError).toHaveBeenCalledWith(expectedMessage);
    });

    it('should handle exceptions when reading from storage', async () => {
        (StorageUtil.get as jest.Mock).mockRejectedValue(
            new Error('Storage failed'),
        );

        const errorMessage = 'Error after storage failure';
        await UDAErrorLogger.error(errorMessage);

        expect(mockError).toHaveBeenCalledTimes(1);
        const expectedMessage = 'Error: ' + errorMessage;
        expect(mockError).toHaveBeenCalledWith(expectedMessage);
    });

    it('should handle non-string error messages', async () => {
        const errorObject = { code: 500, details: 'Internal Server Error' };
        await UDAErrorLogger.error(errorObject);

        expect(mockError).toHaveBeenCalledTimes(1);
        const expectedMessage =
            'UserID: test-user-123 Error: ' + JSON.stringify(errorObject);
        // Note: The original code had a bug where it would concatenate the object, resulting in '[object Object]'.
        // I've updated the test to reflect the actual stringified behavior. If this is not desired, the source code should be changed.
        // Assuming the source code stringifies the object:
        expect(mockError).toHaveBeenCalledWith(expectedMessage);
    });

    it('should handle circular objects without throwing', async () => {
        const circular: Record<string, unknown> = { name: 'loop' };
        circular.self = circular;
        await expect(UDAErrorLogger.error(circular)).resolves.toBeUndefined();
        expect(mockError).toHaveBeenCalledTimes(1);
    });

    it('should not throw when logger.error throws', async () => {
        mockError.mockImplementationOnce(() => {
            throw new Error('logger failed');
        });
        await expect(UDAErrorLogger.error('boom')).resolves.toBeUndefined();
    });

    describe('resolveLogTransportOptions', () => {
        const originalEnv = process.env;
        const originalGlobalConfig = (globalThis as any).UDAGlobalConfig;

        afterEach(() => {
            process.env = originalEnv;
            (globalThis as any).UDAGlobalConfig = originalGlobalConfig;
        });

        it('returns null when no token URL is configured', () => {
            expect(resolveLogTransportOptions('')).toBeNull();
        });

        it('splits an https URL into host, port and path', () => {
            expect(
                resolveLogTransportOptions('https://token.example.com/'),
            ).toEqual({
                host: 'token.example.com',
                port: 443,
                path: '/logging/error',
                ssl: true,
            });
        });

        it('keeps an explicit port and a path prefix', () => {
            expect(
                resolveLogTransportOptions('http://localhost:3000/nest'),
            ).toEqual({
                host: 'localhost',
                port: 3000,
                path: '/nest/logging/error',
                ssl: false,
            });
        });

        it('rebuilds the shared logger when the log URL changes', async () => {
            process.env = {
                ...originalEnv,
                tokenProdUrl: 'https://token.prod.example.com/',
                tokenTestUrl: 'https://token.test.example.com/',
            };
            (globalThis as any).UDAGlobalConfig = { environment: 'PROD' };
            await UDAErrorLogger.error('first');
            await UDAErrorLogger.error('same URL');
            expect(mockCreateLogger).toHaveBeenCalledTimes(1);

            (globalThis as any).UDAGlobalConfig = { environment: 'TEST' };
            await UDAErrorLogger.error('after switch');
            expect(mockCreateLogger).toHaveBeenCalledTimes(2);
        });

        it('follows the environment at call time', () => {
            process.env = {
                ...originalEnv,
                tokenProdUrl: 'https://token.prod.example.com/',
                tokenTestUrl: 'https://token.test.example.com/',
            };
            (globalThis as any).UDAGlobalConfig = { environment: 'PROD' };
            expect(resolveLogTransportOptions()?.host).toBe(
                'token.prod.example.com',
            );

            (globalThis as any).UDAGlobalConfig = { environment: 'TEST' };
            expect(resolveLogTransportOptions()?.host).toBe(
                'token.test.example.com',
            );
        });
    });

    describe('real StorageUtil JSON round-trip', () => {
        afterEach(() => {
            window.localStorage.clear();
            jest.dontMock('../../storage');
            jest.resetModules();
        });

        it('attaches UserID from real JSON-serialized authData in localStorage', async () => {
            jest.resetModules();
            jest.doMock('../../storage', () =>
                jest.requireActual('../../storage'),
            );
            const freshWinston = await import('winston');
            (freshWinston.createLogger as jest.Mock).mockReturnValue({
                error: mockError,
                log: mockLog,
            });
            const { StorageUtil: RealStorageUtil } =
                await import('../../storage');
            const { CONFIG } = await import('../../../config');
            const { UDAErrorLogger: RealLogger } = await import('../error-log');

            await RealStorageUtil.add(
                { authData: { id: 'real-user-1' } },
                CONFIG.USER_AUTH_DATA_KEY,
                true,
            );

            await RealLogger.error('real storage test');
            expect(mockError).toHaveBeenCalledWith(
                'UserID: real-user-1 Error: real storage test',
            );
        });

        it('logs without UserID when localStorage contains malformed JSON', async () => {
            const consoleErrorSpy = jest
                .spyOn(console, 'error')
                .mockImplementation(() => {});
            jest.resetModules();
            jest.doMock('../../storage', () =>
                jest.requireActual('../../storage'),
            );
            const freshWinston = await import('winston');
            (freshWinston.createLogger as jest.Mock).mockReturnValue({
                error: mockError,
                log: mockLog,
            });
            const { CONFIG } = await import('../../../config');
            const { UDAErrorLogger: RealLogger } = await import('../error-log');

            window.localStorage.setItem(
                CONFIG.USER_AUTH_DATA_KEY,
                '{corrupt-json',
            );

            await RealLogger.error('corrupt storage test');
            expect(mockError).toHaveBeenCalledWith(
                'Error: corrupt storage test',
            );
            consoleErrorSpy.mockRestore();
        });
    });
});
