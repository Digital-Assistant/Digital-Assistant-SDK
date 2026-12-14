import { ApiClient, apiClient } from '../apiClient';
import { store } from '../../store';
import {
    setKeycloakSessionData,
    setUserSessionData,
    setUserData,
    clearUserData,
} from '../../store/slices/userSlice';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { AppConfig } from '../../config/AppConfig';
import { CustomConfig } from '../../config/CustomConfig';
import {
    clearAuthToken,
    setAuthToken,
    setAuthTokenRenewer,
} from '../hostAuthToken';
import { version } from '../../../package.json';

const AUTH = {
    realm: 'customer-realm',
    clientId: 'customer-client',
    clientSecret: 'customer-secret',
};
const NO_AUTH = { realm: '', clientId: '', clientSecret: '' };

const echo = (target: ApiClient) => {
    const adapter = new MockAdapter(target.getAxiosInstance());
    adapter
        .onAny()
        .reply((cfg: any) => [
            200,
            { baseURL: cfg.baseURL, headers: cfg.headers },
        ]);
    return adapter;
};

const setupGlobalConfig = (globalThis as any).UDAGlobalConfig;

describe('ApiClient', () => {
    let client: ApiClient;
    let mockAxios: MockAdapter;
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
        Object.assign(CustomConfig, AUTH);
        (globalThis as any).UDAGlobalConfig = CustomConfig;
        // Clear store state
        store.dispatch(clearUserData());

        // Create a new client instance for each test
        client = new ApiClient({
            baseURL: 'https://api.test.com',
        });

        // Create axios mock adapter on the client's axios instance
        mockAxios = new MockAdapter(client.getAxiosInstance());

        // Spy on console.warn to suppress output and allow for assertions
        consoleWarnSpy = jest
            .spyOn(console, 'warn')
            .mockImplementation(() => {});
    });

    afterEach(() => {
        Object.assign(CustomConfig, NO_AUTH);
        (globalThis as any).UDAGlobalConfig = setupGlobalConfig;
        // Reset all mocks after each test
        mockAxios.reset();
        // Restore the original console.warn
        consoleWarnSpy.mockRestore();
    });

    afterAll(() => {
        // Restore axios after all tests
        mockAxios.restore();
    });

    describe('Constructor and Configuration', () => {
        it('should create client with default configuration', () => {
            const defaultClient = new ApiClient();
            const config = defaultClient.getConfig();

            expect(config.timeout).toBe(30000);
        });

        it('should create client with custom configuration', () => {
            const customConfig = {
                baseURL: 'https://custom.api.com',
                timeout: 60000,
                additionalHeaders: { 'X-Custom': 'header' },
            };

            const customClient = new ApiClient(customConfig);
            const config = customClient.getConfig();

            expect(config.baseURL).toBe('https://custom.api.com');
            expect(config.timeout).toBe(60000);
            expect(config.additionalHeaders).toEqual({ 'X-Custom': 'header' });
        });

        it('should update base URL after creation', () => {
            const newBaseURL = 'https://new.api.com';
            client.updateBaseURL(newBaseURL);

            expect(client.getConfig().baseURL).toBe(newBaseURL);
        });

        it('should update headers after creation', () => {
            const newHeaders = { 'X-Updated': 'header' };
            client.updateHeaders(newHeaders);

            // Verify headers were updated on the axios instance
            expect(client.getAxiosInstance().defaults.headers.common).toEqual(
                expect.objectContaining(newHeaders),
            );
        });
    });

    describe('HTTP Methods', () => {
        it('should make GET request', async () => {
            const responseData = { id: 1, name: 'Test User' };
            mockAxios.onGet('/users/1').reply(200, responseData);

            const response = await client.get('/users/1');

            expect(response.status).toBe(200);
            expect(response.data).toEqual(responseData);
        });

        it('should make POST request with data', async () => {
            const postData = { name: 'New User', email: 'user@test.com' };
            const responseData = { id: 2, ...postData };
            mockAxios.onPost('/users', postData).reply(201, responseData);

            const response = await client.post('/users', postData);

            expect(response.status).toBe(201);
            expect(response.data).toEqual(responseData);
        });

        it('should make PUT request', async () => {
            const putData = { name: 'Updated User' };
            const responseData = { id: 1, ...putData };
            mockAxios.onPut('/users/1', putData).reply(200, responseData);

            const response = await client.put('/users/1', putData);

            expect(response.status).toBe(200);
            expect(response.data).toEqual(responseData);
        });

        it('should make PATCH request', async () => {
            const patchData = { status: 'active' };
            const responseData = { id: 1, name: 'User', status: 'active' };
            mockAxios.onPatch('/users/1', patchData).reply(200, responseData);

            const response = await client.patch('/users/1', patchData);

            expect(response.status).toBe(200);
            expect(response.data).toEqual(responseData);
        });

        it('should make DELETE request', async () => {
            mockAxios.onDelete('/users/1').reply(204);

            const response = await client.delete('/users/1');

            expect(response.status).toBe(204);
        });

        it('should handle request with custom config', async () => {
            const responseData = { data: 'test' };
            const customConfig = { timeout: 5000 };

            mockAxios.onGet('/test').reply((config) => {
                expect(config.timeout).toBe(5000);
                return [200, responseData];
            });

            const response = await client.get('/test', customConfig);

            expect(response.status).toBe(200);
            expect(response.data).toEqual(responseData);
        });
    });

    describe('Client identity headers', () => {
        const sentHeaders = async (
            target: ApiClient,
            url: string,
            config?: { baseURL: string },
        ) => {
            const adapter = echo(target);
            const response = await target.get(url, config);
            adapter.restore();
            return response.data.headers;
        };

        afterEach(() => {
            CustomConfig.udanClient = '';
        });

        it('should send the package.json version on Server requests', async () => {
            const headers = await sentHeaders(client, '/users/1');

            expect(version).toMatch(/^\d+\.\d+\.\d+/);
            expect(headers['UDAN-SDK-Version']).toBe(version);
        });

        it('should send UDAN-Client when the host set udanClient', async () => {
            AppConfig({ udanClient: ' host-app/1.2.3 ' });

            const headers = await sentHeaders(client, '/users/1');

            expect(headers['UDAN-Client']).toBe('host-app/1.2.3');
        });

        it.each(['', '   ', undefined])(
            'should omit UDAN-Client when udanClient is %p',
            async (udanClient) => {
                CustomConfig.udanClient = udanClient as string;

                const headers = await sentHeaders(client, '/users/1');

                expect(headers['UDAN-Client']).toBeUndefined();
                expect(headers['UDAN-SDK-Version']).toBe(version);
            },
        );

        it('should no longer send X-SDK-Client', async () => {
            const headers = await sentHeaders(client, '/users/1');

            expect(headers['X-SDK-Client']).toBeUndefined();
        });

        it.each([
            'https://api.test.com/api/users/1',
            'https://API.test.com:443/api/users/1',
        ])(
            'should send the headers to the absolute Server URL %s',
            async (url) => {
                CustomConfig.udanClient = 'host-app/1.2.3';
                const target = new ApiClient({
                    baseURL: 'https://api.test.com/api/',
                });

                const headers = await sentHeaders(target, url);

                expect(headers['UDAN-SDK-Version']).toBe(version);
                expect(headers['UDAN-Client']).toBe('host-app/1.2.3');
            },
        );

        it.each([
            'https://third-party.test.com/api/users/1',
            '//third-party.test.com/api/users/1',
            'https://api.test.com.third-party.test.com/api/users/1',
            'https://api.test.com/apiary/users/1',
            'https://api.test.com/token/user/token',
        ])('should not send the headers to %s', async (url) => {
            CustomConfig.udanClient = 'host-app/1.2.3';
            const target = new ApiClient({
                baseURL: 'https://api.test.com/api',
            });

            const headers = await sentHeaders(target, url);

            expect(headers['UDAN-SDK-Version']).toBeUndefined();
            expect(headers['UDAN-Client']).toBeUndefined();
            expect(headers['X-SDK-Client']).toBeUndefined();
        });

        it('should not send the headers when a request overrides the base URL', async () => {
            const headers = await sentHeaders(client, '/users/1', {
                baseURL: 'https://third-party.test.com',
            });

            expect(headers['UDAN-SDK-Version']).toBeUndefined();
        });

        it('should check absolute URLs against apiBaseUrl when no base URL is fixed', async () => {
            AppConfig({ apiBaseUrl: 'https://server.test.com/api' });
            const target = new ApiClient();

            const server = await sentHeaders(
                target,
                'https://server.test.com/api/users/1',
            );
            const other = await sentHeaders(
                target,
                'https://third-party.test.com/users/1',
            );
            CustomConfig.apiBaseUrl = '';

            expect(server['UDAN-SDK-Version']).toBe(version);
            expect(other['UDAN-SDK-Version']).toBeUndefined();
        });
    });

    describe('Authentication Integration', () => {
        it('should attach JWT token from Keycloak session data', async () => {
            const token = 'keycloak-jwt-token';
            store.dispatch(setKeycloakSessionData({ token }));

            // Create new client to get updated interceptors
            const authenticatedClient = new ApiClient({
                baseURL: 'https://api.test.com',
            });
            const mockAuth = new MockAdapter(
                authenticatedClient.getAxiosInstance(),
            );

            mockAuth.onGet('/protected').reply((config) => {
                expect(config.headers?.Authorization).toBe(`Bearer ${token}`);
                expect(config.headers?.['UDAN-SDK-Version']).toBe(version);
                return [200, { message: 'authenticated' }];
            });

            const response = await authenticatedClient.get('/protected');

            expect(response.status).toBe(200);
            expect(response.data).toEqual({ message: 'authenticated' });

            mockAuth.restore();
        });

        it('should attach JWT token from user session data', async () => {
            const token = 'user-session-token';
            store.dispatch(setUserSessionData({ authData: { token } }));

            const authenticatedClient = new ApiClient({
                baseURL: 'https://api.test.com',
            });
            const mockAuth = new MockAdapter(
                authenticatedClient.getAxiosInstance(),
            );

            mockAuth.onGet('/protected').reply((config) => {
                expect(config.headers?.Authorization).toBe(`Bearer ${token}`);
                return [200, { message: 'authenticated' }];
            });

            await authenticatedClient.get('/protected');
            mockAuth.restore();
        });

        it('should attach JWT token from user data', async () => {
            const token = 'user-data-token';
            store.dispatch(setUserData({ token }));

            const authenticatedClient = new ApiClient({
                baseURL: 'https://api.test.com',
            });
            const mockAuth = new MockAdapter(
                authenticatedClient.getAxiosInstance(),
            );

            mockAuth.onGet('/protected').reply((config) => {
                expect(config.headers?.Authorization).toBe(`Bearer ${token}`);
                return [200, { message: 'authenticated' }];
            });

            await authenticatedClient.get('/protected');
            mockAuth.restore();
        });

        it('should prioritize Keycloak token over other tokens', async () => {
            const keycloakToken = 'keycloak-priority-token';
            const userToken = 'user-token';

            store.dispatch(setKeycloakSessionData({ token: keycloakToken }));
            store.dispatch(
                setUserSessionData({ authData: { token: userToken } }),
            );

            const authenticatedClient = new ApiClient({
                baseURL: 'https://api.test.com',
            });
            const mockAuth = new MockAdapter(
                authenticatedClient.getAxiosInstance(),
            );

            mockAuth.onGet('/protected').reply((config) => {
                expect(config.headers?.Authorization).toBe(
                    `Bearer ${keycloakToken}`,
                );
                return [200, { message: 'authenticated' }];
            });

            await authenticatedClient.get('/protected');
            mockAuth.restore();
        });

        it('should not attach Authorization header when no token exists', async () => {
            store.dispatch(clearUserData());

            const unauthenticatedClient = new ApiClient({
                baseURL: 'https://api.test.com',
            });
            const mockAuth = new MockAdapter(
                unauthenticatedClient.getAxiosInstance(),
            );

            mockAuth.onGet('/public').reply((config) => {
                expect(config.headers?.Authorization).toBeUndefined();
                expect(config.headers?.['UDAN-SDK-Version']).toBe(version);
                return [200, { message: 'public' }];
            });

            await unauthenticatedClient.get('/public');
            mockAuth.restore();
        });
    });

    describe('Error Handling', () => {
        it('should handle 400 Bad Request error', async () => {
            mockAxios
                .onGet('/invalid')
                .reply(400, { error: 'Invalid request' });

            await expect(client.get('/invalid')).rejects.toMatchObject({
                message: expect.stringContaining('400'),
                status: 400,
                data: { error: 'Invalid request' },
            });
        });

        it('should handle 401 Unauthorized error and log a warning', async () => {
            mockAxios.onGet('/unauthorized').reply(401);

            await expect(client.get('/unauthorized')).rejects.toMatchObject({
                message:
                    'Unauthorized - Authentication required or token expired',
                status: 401,
            });

            // Verify that the warning was logged
            expect(consoleWarnSpy).toHaveBeenCalledWith(
                'API Client: Unauthorized request detected. Token may be expired.',
            );
        });

        it('should handle 403 Forbidden error', async () => {
            mockAxios.onGet('/forbidden').reply(403);

            await expect(client.get('/forbidden')).rejects.toMatchObject({
                message: 'Forbidden - Insufficient permissions',
                status: 403,
            });
        });

        it('should handle 404 Not Found error', async () => {
            mockAxios.onGet('/notfound').reply(404);

            await expect(client.get('/notfound')).rejects.toMatchObject({
                message: 'Not Found - The requested resource does not exist',
                status: 404,
            });
        });

        it('should handle 500 Internal Server Error', async () => {
            mockAxios.onGet('/servererror').reply(500);

            await expect(client.get('/servererror')).rejects.toMatchObject({
                message:
                    'Internal Server Error - Something went wrong on the server',
                status: 500,
            });
        });

        it('should handle network timeout error', async () => {
            mockAxios.onGet('/timeout').timeout();

            await expect(client.get('/timeout')).rejects.toMatchObject({
                message: expect.stringContaining('timeout'),
                code: 'ECONNABORTED',
            });
        });

        it('should handle network error', async () => {
            mockAxios.onGet('/network').networkError();

            await expect(client.get('/network')).rejects.toMatchObject({
                message: 'Network Error',
            });
        });

        it('should dispatch unauthorized event on 401 error', async () => {
            // The source calls trigger('UDAGetNewToken', ...) from ../util/node/events
            // We verify console.warn is called as the observable side-effect of handleUnauthorizedError
            mockAxios.onGet('/unauthorized').reply(401);

            try {
                await client.get('/unauthorized');
            } catch (error) {
                // Expected to fail
            }

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                'API Client: Unauthorized request detected. Token may be expired.',
            );
        });
    });

    describe('TypeScript Generics', () => {
        interface User {
            id: number;
            name: string;
            email: string;
        }

        it('should support typed GET requests', async () => {
            const userData: User = {
                id: 1,
                name: 'John Doe',
                email: 'john@test.com',
            };
            mockAxios.onGet('/users/1').reply(200, userData);

            const response = await client.get<User>('/users/1');

            expect(response.data).toEqual(userData);
            // TypeScript should infer response.data as User type
            expect(response.data.name).toBe('John Doe');
        });

        it('should support typed POST requests', async () => {
            const createData = { name: 'Jane Doe', email: 'jane@test.com' };
            const responseData: User = { id: 2, ...createData };

            mockAxios.onPost('/users', createData).reply(201, responseData);

            const response = await client.post<User>('/users', createData);

            expect(response.data).toEqual(responseData);
            expect(response.data.id).toBe(2);
        });
    });

    describe('Default Export', () => {
        it('should export a default apiClient instance', () => {
            expect(apiClient).toBeInstanceOf(ApiClient);
        });

        it('should allow creating multiple client instances', () => {
            const client1 = new ApiClient({ baseURL: 'https://api1.com' });
            const client2 = new ApiClient({ baseURL: 'https://api2.com' });

            expect(client1.getConfig().baseURL).toBe('https://api1.com');
            expect(client2.getConfig().baseURL).toBe('https://api2.com');
            expect(client1).not.toBe(client2);
        });
    });

    describe('Request Matching and Validation', () => {
        it('should match requests with query parameters', async () => {
            const responseData = { results: ['item1', 'item2'] };

            mockAxios
                .onGet('/search', { params: { q: 'test', limit: 10 } })
                .reply(200, responseData);

            const response = await client.get('/search', {
                params: { q: 'test', limit: 10 },
            });

            expect(response.data).toEqual(responseData);
        });

        it('should match POST requests with specific headers', async () => {
            const postData = { message: 'test' };
            const responseData = { id: 1, status: 'sent' };

            mockAxios.onPost('/messages', postData).reply((config) => {
                expect(config.headers?.['X-Custom-Header']).toBe('value');
                return [201, responseData];
            });

            const response = await client.post('/messages', postData, {
                headers: { 'X-Custom-Header': 'value' },
            });

            expect(response.data).toEqual(responseData);
        });

        it('should handle unmatched requests gracefully', async () => {
            // Don't set up any mocks

            await expect(client.get('/unmatched')).rejects.toMatchObject({
                message: 'Not Found - The requested resource does not exist',
            });
        });
    });

    describe('Runtime environment', () => {
        const originalEnv = process.env;
        const originalGlobalConfig = (globalThis as any).UDAGlobalConfig;
        const pristine = { ...CustomConfig };
        const PROD_BASE = 'https://prod.example.com/api';
        const TEST_BASE = 'https://test.example.com/api';

        beforeEach(() => {
            process.env = {
                ...originalEnv,
                baseProdURL: PROD_BASE,
                baseTestURL: TEST_BASE,
            };
            Object.assign(CustomConfig, pristine, AUTH);
            (globalThis as any).UDAGlobalConfig = CustomConfig;
        });

        afterEach(() => {
            process.env = originalEnv;
            Object.assign(CustomConfig, pristine);
            (globalThis as any).UDAGlobalConfig = originalGlobalConfig;
        });

        it('sends requests to the PROD base by default', async () => {
            const adapter = echo(apiClient);
            const response = await apiClient.get('/search');
            expect(response.data.baseURL).toBe(PROD_BASE);
            expect(apiClient.getBaseURL()).toBe(PROD_BASE);
            adapter.restore();
        });

        it('switches to TEST on the next request after AppConfig({ environment: "TEST" })', async () => {
            const adapter = echo(apiClient);
            expect((await apiClient.get('/search')).data.baseURL).toBe(
                PROD_BASE,
            );

            AppConfig({ environment: 'TEST' } as any);

            expect((await apiClient.get('/search')).data.baseURL).toBe(
                TEST_BASE,
            );
            adapter.restore();
        });

        it('an explicit apiBaseUrl beats the environment', async () => {
            const adapter = echo(apiClient);
            AppConfig({
                environment: 'TEST',
                apiBaseUrl: 'https://custom.example.com/api',
            } as any);

            const response = await apiClient.get('/search');
            expect(response.data.baseURL).toBe(
                'https://custom.example.com/api',
            );
            adapter.restore();
        });

        it('the constructor baseURL still wins', async () => {
            const fixed = new ApiClient({
                baseURL: 'https://fixed.example.com',
            });
            const adapter = echo(fixed);
            AppConfig({
                environment: 'TEST',
                apiBaseUrl: 'https://custom.example.com/api',
            } as any);

            const response = await fixed.get('/search');
            expect(response.data.baseURL).toBe('https://fixed.example.com');
            adapter.restore();
        });

        it('updateBaseURL() wins, and an empty value returns to runtime resolution', async () => {
            const dynamic = new ApiClient();
            const adapter = echo(dynamic);

            dynamic.updateBaseURL('https://pinned.example.com');
            expect((await dynamic.get('/search')).data.baseURL).toBe(
                'https://pinned.example.com',
            );

            dynamic.updateBaseURL('');
            AppConfig({ environment: 'TEST' } as any);
            expect((await dynamic.get('/search')).data.baseURL).toBe(TEST_BASE);
            adapter.restore();
        });

        it('adds the UDAN-Realm header for a non-default realm', async () => {
            const adapter = echo(apiClient);
            AppConfig({ realm: 'customer-realm' } as any);

            const response = await apiClient.get('/search');
            expect(response.data.headers['UDAN-Realm']).toBe('customer-realm');
            adapter.restore();
        });

        it('always sends the UDAN-Realm header, also for realm UDAN', async () => {
            const adapter = echo(apiClient);
            AppConfig({ realm: 'UDAN' } as any);

            const response = await apiClient.get('/search');
            expect(response.data.headers['UDAN-Realm']).toBe('UDAN');
            adapter.restore();
        });

        it.each(['realm', 'clientId'])(
            'rejects the request when %s is missing (no default)',
            async (key) => {
                const adapter = echo(apiClient);
                (CustomConfig as any)[key] = '';

                await expect(apiClient.get('/search')).rejects.toMatchObject({
                    message: expect.stringContaining(
                        `UDA is not configured: ${key}`,
                    ),
                });
                adapter.restore();
            },
        );

        it('lists every missing key in one error', async () => {
            const adapter = echo(apiClient);
            Object.assign(CustomConfig, NO_AUTH);

            await expect(apiClient.get('/search')).rejects.toMatchObject({
                message: expect.stringContaining('realm, clientId required'),
            });
            adapter.restore();
        });

        it('sends the request when clientSecret is not configured', async () => {
            const adapter = echo(apiClient);
            (CustomConfig as any).clientSecret = '';

            const response = await apiClient.get('/search');
            expect(response.data.headers['UDAN-Realm']).toBe('customer-realm');
            adapter.restore();
        });
    });

    describe('Host-provided token', () => {
        let adapter: MockAdapter;

        beforeEach(() => {
            adapter = echo(apiClient);
        });

        afterEach(() => {
            clearAuthToken();
            adapter.restore();
        });

        it('sends the host token as bearer', async () => {
            setAuthToken({
                token: 'host-token',
                expiresAt: Date.now() + 60_000,
                authsource: 'keycloak',
                sub: 'user-1',
            });

            const response = await apiClient.get('/search');
            expect(response.data.headers.Authorization).toBe(
                'Bearer host-token',
            );
        });

        it('prefers the host token over a stored Keycloak token', async () => {
            store.dispatch(setKeycloakSessionData({ token: 'store-token' }));
            setAuthToken({ token: 'host-token' });

            const response = await apiClient.get('/search');
            expect(response.data.headers.Authorization).toBe(
                'Bearer host-token',
            );
        });

        it('stops sending the token after clearAuthToken', async () => {
            setAuthToken({ token: 'host-token' });
            clearAuthToken();

            const response = await apiClient.get('/search');
            expect(response.data.headers.Authorization).toBeUndefined();
        });

        it('calls the renewer when the token is expired and sends the new token', async () => {
            const renewer = jest.fn().mockResolvedValue({
                token: 'renewed-token',
                expiresAt: Date.now() + 60_000,
            });
            setAuthToken({ token: 'old-token', expiresAt: Date.now() - 1000 });
            setAuthTokenRenewer(renewer);

            const response = await apiClient.get('/search');
            expect(renewer).toHaveBeenCalledTimes(1);
            expect(response.data.headers.Authorization).toBe(
                'Bearer renewed-token',
            );
        });

        it('renews once for concurrent requests', async () => {
            const renewer = jest.fn().mockResolvedValue({
                token: 'renewed-token',
                expiresAt: Date.now() + 60_000,
            });
            setAuthToken({ token: 'old-token', expiresAt: Date.now() - 1000 });
            setAuthTokenRenewer(renewer);

            await Promise.all([
                apiClient.get('/search'),
                apiClient.get('/search'),
                apiClient.get('/search'),
            ]);
            expect(renewer).toHaveBeenCalledTimes(1);
        });

        it('does not send an expired token that cannot be renewed', async () => {
            setAuthToken({ token: 'old-token', expiresAt: Date.now() - 1000 });

            const response = await apiClient.get('/search');
            expect(response.data.headers.Authorization).toBeUndefined();
        });

        it('does not send the token when the renewer fails', async () => {
            setAuthToken({ token: 'old-token', expiresAt: Date.now() - 1000 });
            setAuthTokenRenewer(jest.fn().mockRejectedValue(new Error('no')));
            jest.spyOn(console, 'error').mockImplementation(() => {});

            const response = await apiClient.get('/search');
            expect(response.data.headers.Authorization).toBeUndefined();
        });

        it('rejects an empty token', () => {
            expect(() => setAuthToken({ token: ' ' })).toThrow(TypeError);
        });

        it('still requires realm and clientId when a host token is set', async () => {
            setAuthToken({ token: 'host-token' });
            Object.assign(CustomConfig, NO_AUTH);

            await expect(apiClient.get('/search')).rejects.toMatchObject({
                message: expect.stringContaining('UDA is not configured'),
            });
        });
    });
});
