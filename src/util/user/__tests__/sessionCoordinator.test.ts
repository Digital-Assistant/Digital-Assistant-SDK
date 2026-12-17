/**
 * Unit and integration tests for sessionCoordinator and the decoupled user session DAG:
 * UDASendSessionData -> UDABindAuthenticatedAccount -> UDABindAccount -> sessionCoordinator
 */

import {
    createSessionEvent,
    deliverSessionData,
    deliverSessionDataToBackground,
    dispatchSessionEvent,
    sendSessionMessageToTab,
} from '../sessionCoordinator';
import { UDASendSessionData } from '../UDASendSessionData';
import { keyCloakStore } from '../KeycloakStore';
import { ENDPOINT } from '../../../config/endpoints';
import { UDASessionData } from '../../../models/UDASessionData';
import { apiClient } from '../../../services/apiClient';
import { StorageUtil } from '../../storage';
import { getUDASessionName } from '../../browser';
import {
    getBrowserVar,
    getUDABrowserPlugin,
} from '../../browser/browserConstants';
import { getTab } from '../../screen';
import { UDAConsoleLogger } from '../../error';

// Mock only leaf I/O boundaries — zero mocks between user session modules
jest.mock('../../../services/apiClient', () => ({
    apiClient: {
        get: jest.fn(),
        post: jest.fn(),
    },
}));
jest.mock('../../storage', () => ({
    StorageUtil: {
        add: jest.fn(),
    },
}));
jest.mock('../../browser', () => ({
    getUDASessionName: jest.fn(() => 'uda-session'),
}));
jest.mock('../../browser/browserConstants', () => ({
    getUDABrowserPlugin: jest.fn(() => false),
    getBrowserVar: jest.fn(),
}));
jest.mock('../../screen', () => ({
    getTab: jest.fn(),
}));
jest.mock('../../error', () => ({
    UDAConsoleLogger: {
        info: jest.fn(),
    },
}));

describe('sessionCoordinator', () => {
    let sessionData: UDASessionData;
    let dispatchEventSpy: jest.SpyInstance;
    const originalEnv = process.env;
    const originalGlobalConfig = (globalThis as { UDAGlobalConfig?: unknown })
        .UDAGlobalConfig;

    beforeEach(() => {
        jest.clearAllMocks();

        process.env = {
            ...originalEnv,
            tokenProdUrl: 'https://token.example.com',
        };
        (globalThis as { UDAGlobalConfig?: unknown }).UDAGlobalConfig = {
            realm: 'test-realm',
            clientId: 'test-client-id',
        };

        sessionData = {
            sessionKey: 'session-key-1',
            authenticated: true,
            authenticationSource: 'keycloak',
            authData: {
                id: 'user-123',
                email: 'user@example.com',
                token: 'existing-token',
            },
        } as UDASessionData;

        dispatchEventSpy = jest
            .spyOn(document, 'dispatchEvent')
            .mockImplementation(() => true);
        (getUDABrowserPlugin as jest.Mock).mockReturnValue(false);
    });

    afterEach(() => {
        dispatchEventSpy.mockRestore();
        process.env = originalEnv;
        (globalThis as { UDAGlobalConfig?: unknown }).UDAGlobalConfig =
            originalGlobalConfig;
    });

    describe('createSessionEvent & dispatchSessionEvent', () => {
        it('creates CustomEvents for known actions and empty object for unknown action', () => {
            const userEvent = createSessionEvent(
                sessionData,
                'UDAUserSessionData',
            ) as CustomEvent;
            expect(userEvent.type).toBe('UDAUserSessionData');
            expect(userEvent.detail.data).toBe(JSON.stringify(sessionData));

            const authEvent = createSessionEvent(
                sessionData,
                'UDAAuthenticatedUserSessionData',
            ) as CustomEvent;
            expect(authEvent.type).toBe('UDAAuthenticatedUserSessionData');

            const alertEvent = createSessionEvent(
                sessionData,
                'UDAAlertMessageData',
                'hello',
            ) as CustomEvent;
            expect(alertEvent.type).toBe('UDAAlertMessageData');
            expect(alertEvent.detail.data).toBe('hello');

            expect(createSessionEvent(sessionData, 'UnknownAction')).toEqual(
                {},
            );
        });

        it('dispatches via document.dispatchEvent by default', () => {
            dispatchSessionEvent(
                sessionData,
                'UDAAuthenticatedUserSessionData',
            );

            expect(dispatchEventSpy).toHaveBeenCalledTimes(1);
            const event = dispatchEventSpy.mock.calls[0][0] as CustomEvent;
            expect(event.type).toBe('UDAAuthenticatedUserSessionData');
        });
    });

    describe('sendSessionMessageToTab & deliverSessionDataToBackground', () => {
        it('sends serialized session data to the active tab', async () => {
            const sendMessage = jest.fn().mockResolvedValue(undefined);
            await sendSessionMessageToTab(
                42,
                sessionData,
                'UDAAuthenticatedUserSessionData',
                '',
                { tabs: { sendMessage } },
            );

            expect(sendMessage).toHaveBeenCalledWith(42, {
                action: 'UDAAuthenticatedUserSessionData',
                data: JSON.stringify(sessionData),
            });
        });

        it('sends alert message text directly for UDAAlertMessageData', async () => {
            const sendMessage = jest.fn().mockResolvedValue(undefined);
            await sendSessionMessageToTab(
                42,
                sessionData,
                'UDAAlertMessageData',
                'Alert text',
                { tabs: { sendMessage } },
            );

            expect(sendMessage).toHaveBeenCalledWith(42, {
                action: 'UDAAlertMessageData',
                data: 'Alert text',
            });
        });

        it('returns false and logs when no active tab is found', async () => {
            (getTab as jest.Mock).mockResolvedValue(null);

            const delivered = await deliverSessionDataToBackground(sessionData);

            expect(delivered).toBe(false);
            expect(UDAConsoleLogger.info).toHaveBeenCalledWith(
                'No active tab identified.',
                2,
            );
        });

        it('routes deliverSessionData to background tab in plugin mode', async () => {
            const sendMessage = jest.fn().mockResolvedValue(undefined);
            (getUDABrowserPlugin as jest.Mock).mockReturnValue(true);
            (getTab as jest.Mock).mockResolvedValue({ id: 99 });
            (getBrowserVar as jest.Mock).mockReturnValue({
                tabs: { sendMessage },
            });

            await deliverSessionData(
                sessionData,
                'UDAAuthenticatedUserSessionData',
            );

            expect(sendMessage).toHaveBeenCalledWith(99, {
                action: 'UDAAuthenticatedUserSessionData',
                data: JSON.stringify(sessionData),
            });
        });
    });

    describe('full bind -> session-check -> notify integration flow', () => {
        it('binds missing-token plugin session and notifies background tab without cycles', async () => {
            const sendMessage = jest.fn().mockResolvedValue(undefined);
            (getUDABrowserPlugin as jest.Mock).mockReturnValue(true);
            (getTab as jest.Mock).mockResolvedValue({ id: 55 });
            (getBrowserVar as jest.Mock).mockReturnValue({
                tabs: { sendMessage },
            });
            (apiClient.post as jest.Mock)
                .mockResolvedValueOnce({ id: 'backend-user-1' }) // CheckUserId
                .mockResolvedValueOnce({ data: { token: 'minted-jwt' } }) // tokenUrl
                .mockResolvedValueOnce({ data: { bound: true } }); // CheckUserSession

            const unboundSession = {
                sessionKey: 'session-key-1',
                authenticationSource: 'keycloak',
                authData: {
                    id: 'user-123',
                    email: 'user@example.com',
                },
            } as UDASessionData;

            await UDASendSessionData(unboundSession, 'UDAUserSessionData');

            expect(apiClient.post).toHaveBeenNthCalledWith(
                1,
                ENDPOINT.CheckUserId,
                {
                    authid: 'user-123',
                    emailid: 'user@example.com',
                    authsource: 'keycloak',
                },
            );
            expect(apiClient.post).toHaveBeenNthCalledWith(
                2,
                'https://token.example.com' + ENDPOINT.tokenUrl,
                {
                    uid: 'user-123',
                    email: 'user@example.com',
                    realm: 'test-realm',
                    clientId: 'test-client-id',
                },
            );
            expect(apiClient.post).toHaveBeenNthCalledWith(
                3,
                ENDPOINT.CheckUserSession,
                {
                    userauthid: 'backend-user-1',
                    usersessionid: 'session-key-1',
                },
            );
            expect(unboundSession.authData.token).toBe('minted-jwt');
            expect(StorageUtil.add).toHaveBeenCalledWith(
                unboundSession,
                getUDASessionName(),
            );
            expect(sendMessage).toHaveBeenCalledTimes(1);
            expect(sendMessage).toHaveBeenCalledWith(55, {
                action: 'UDAAuthenticatedUserSessionData',
                data: JSON.stringify(unboundSession),
            });
        });

        it('runs keyCloakStore end-to-end and dispatches authenticated session event in web mode', async () => {
            (getUDABrowserPlugin as jest.Mock).mockReturnValue(false);
            (apiClient.get as jest.Mock).mockResolvedValueOnce({
                data: 'kc-session-key',
            });
            (apiClient.post as jest.Mock)
                .mockResolvedValueOnce({ id: 'kc-user-42' })
                .mockResolvedValueOnce({ data: { token: 'kc-jwt' } })
                .mockResolvedValueOnce({ data: { ok: true } });

            const initialSession = {
                sessionKey: null,
                authenticated: false,
                authenticationSource: null,
                authData: { id: null, email: null, token: null },
            } as unknown as UDASessionData;

            await keyCloakStore(initialSession, {
                id: 'kc-id',
                email: 'kc@example.com',
            });

            expect(initialSession.sessionKey).toBe('kc-session-key');
            expect(initialSession.authenticated).toBe(true);
            expect(initialSession.authenticationSource).toBe('keycloak');
            expect(initialSession.authData.token).toBe('kc-jwt');
            expect(StorageUtil.add).toHaveBeenCalledWith(
                initialSession,
                'uda-session',
            );
            expect(dispatchEventSpy).toHaveBeenCalledTimes(1);
            const dispatched = dispatchEventSpy.mock.calls[0][0] as CustomEvent;
            expect(dispatched.type).toBe('UDAAuthenticatedUserSessionData');
            expect(JSON.parse(dispatched.detail.data)).toEqual(initialSession);
        });
    });
});
