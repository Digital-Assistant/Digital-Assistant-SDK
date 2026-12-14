import MockAdapter from 'axios-mock-adapter';
import type { ApiClient as ApiClientType } from '../apiClient';
import { CustomConfig } from '../../config/CustomConfig';

const AUTH = { realm: 'customer-realm', clientId: 'customer-client' };
const SERVER = 'https://api.test.com/api';
const REFUSAL = {
    type: 'https://docs.example.com/errors/client-version-unsupported',
    title: 'Client version unsupported',
    status: 400,
    detail: 'Update the SDK.',
    minVersion: '0.15.0',
    upgradeUrl: 'https://docs.example.com/upgrade',
};
const PROBLEM_JSON = { 'content-type': 'application/problem+json' };
const DEPRECATED = {
    deprecation: '@1798761600',
    sunset: 'Mon, 01 Feb 2027 00:00:00 GMT',
    link: '<https://docs.example.com/votes>; rel="deprecation"',
};

describe('Server notices', () => {
    const originalGlobalConfig = window.UDAGlobalConfig;
    let ApiClient: typeof ApiClientType;
    let client: ApiClientType;
    let adapter: MockAdapter;
    let events: { type: string; detail: { link?: string } }[];
    let warn: jest.SpyInstance;

    const listen = (event: Event) =>
        events.push({
            type: event.type,
            detail: (event as CustomEvent).detail,
        });
    const NAMES = ['UDAClientUnsupported', 'UDADeprecationNotice'];

    const newClient = (baseURL: string = SERVER) => {
        const target = new ApiClient({ baseURL });
        return { target, mock: new MockAdapter(target.getAxiosInstance()) };
    };

    beforeEach(() => {
        // The notices are once per page load: each test loads the module anew
        jest.isolateModules(() => {
            ApiClient =
                jest.requireActual<typeof import('../apiClient')>(
                    '../apiClient',
                ).ApiClient;
        });
        Object.assign(CustomConfig, AUTH);
        window.UDAGlobalConfig = CustomConfig;
        ({ target: client, mock: adapter } = newClient());
        events = [];
        NAMES.forEach((name) => document.addEventListener(name, listen));
        warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        NAMES.forEach((name) => document.removeEventListener(name, listen));
        Object.assign(CustomConfig, { realm: '', clientId: '' });
        window.UDAGlobalConfig = originalGlobalConfig;
        warn.mockRestore();
    });

    describe('Problem Details', () => {
        it('adds `problem` and keeps the other ApiError fields', async () => {
            const body = {
                type: 'about:blank',
                title: 'Bad Request',
                status: 400,
                detail: 'domain is missing',
            };
            adapter.onGet('/bad').reply(400, body, PROBLEM_JSON);

            await expect(client.get('/bad')).rejects.toEqual({
                message: 'HTTP Error 400: undefined',
                status: 400,
                data: body,
                problem: body,
            });
            expect(events).toEqual([]);
        });

        it('reads a body that arrives as a string', async () => {
            adapter.onGet('/bad').reply(400, JSON.stringify(REFUSAL));

            await expect(
                client.get('/bad', { transitional: {}, responseType: 'text' }),
            ).rejects.toMatchObject({ problem: REFUSAL });
        });

        it.each([
            undefined,
            '',
            'plain text',
            [1],
            { error: 'old body' },
            { type: 7 },
        ])('leaves `problem` unset for the body %p', async (body) => {
            adapter.onGet('/bad').reply(400, body);

            const error = await client.get('/bad').catch((e) => e);

            expect(error.status).toBe(400);
            expect(error.data).toEqual(body);
            expect(error).not.toHaveProperty('problem');
        });
    });

    describe('UDAClientUnsupported', () => {
        it('is emitted once, with minVersion and upgradeUrl', async () => {
            adapter.onAny().reply(400, REFUSAL, PROBLEM_JSON);

            // Both are in flight before the first refusal arrives
            await Promise.allSettled([client.get('/a'), client.get('/b')]);
            await expect(client.get('/c')).rejects.toBeDefined();

            expect(events).toEqual([
                {
                    type: 'UDAClientUnsupported',
                    detail: {
                        minVersion: '0.15.0',
                        upgradeUrl: 'https://docs.example.com/upgrade',
                    },
                },
            ]);
        });

        it('stops requests to that Server and rejects them the same way', async () => {
            adapter.onAny().reply(400, REFUSAL, PROBLEM_JSON);
            const first = await client.get('/a').catch((e) => e);

            const later = await Promise.all([
                client.get('/b').catch((e) => e),
                client.post('/votes', {}).catch((e) => e),
                client.put('/c', {}).catch((e) => e),
                client.patch('/d', {}).catch((e) => e),
                client.delete('/e').catch((e) => e),
                client.get(`${SERVER}/f`).catch((e) => e),
            ]);

            expect(adapter.history.get).toHaveLength(1);
            expect(adapter.history.post).toHaveLength(0);
            expect(adapter.history.put).toHaveLength(0);
            expect(adapter.history.patch).toHaveLength(0);
            expect(adapter.history.delete).toHaveLength(0);
            later.forEach((error) => expect(error).toEqual(first));
        });

        it('stops other clients of the same Server too', async () => {
            adapter.onAny().reply(400, REFUSAL, PROBLEM_JSON);
            await client.get('/a').catch(() => {});

            const other = newClient();
            other.mock.onAny().reply(200);

            await expect(other.target.get('/b')).rejects.toMatchObject({
                status: 400,
                problem: REFUSAL,
            });
            expect(other.mock.history.get).toHaveLength(0);
        });

        it('does not stop requests to another Server or to third parties', async () => {
            adapter.onGet('/a').reply(400, REFUSAL, PROBLEM_JSON);
            adapter.onGet('https://third-party.test.com/x').reply(200, 'ok');
            await client.get('/a').catch(() => {});

            const other = newClient('https://test.example.com/api');
            other.mock.onAny().reply(200, 'ok');

            await expect(
                client.get('https://third-party.test.com/x'),
            ).resolves.toMatchObject({ data: 'ok' });
            await expect(other.target.get('/b')).resolves.toMatchObject({
                data: 'ok',
            });
        });

        it('ignores the same type from a third party', async () => {
            adapter.onAny().reply(400, REFUSAL, PROBLEM_JSON);

            await client.get('https://third-party.test.com/x').catch(() => {});
            await client.get('/a').catch(() => {});
            expect(adapter.history.get).toHaveLength(2);
            expect(events).toHaveLength(1);
        });

        it('matches on the type, whatever the status', async () => {
            adapter.onAny().reply(410, { ...REFUSAL, status: 410 });

            await client.get('/a').catch(() => {});

            expect(events).toHaveLength(1);
        });

        it('keeps sending after a 400 of another type', async () => {
            adapter.onAny().reply(400, { type: 'about:blank' });

            await client.get('/a').catch(() => {});
            await client.get('/b').catch(() => {});

            expect(adapter.history.get).toHaveLength(2);
            expect(events).toEqual([]);
        });
    });

    describe('UDADeprecationNotice', () => {
        it('warns once and emits the header values once', async () => {
            adapter.onAny().reply(200, {}, DEPRECATED);

            await client.get('/a');
            await client.get('/b');

            expect(events).toEqual([
                {
                    type: 'UDADeprecationNotice',
                    detail: {
                        deprecation: '@1798761600',
                        sunset: 'Mon, 01 Feb 2027 00:00:00 GMT',
                        link: 'https://docs.example.com/votes',
                    },
                },
            ]);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain(
                'Sunset: Mon, 01 Feb 2027 00:00:00 GMT',
            );
            expect(warn.mock.calls[0][0]).toContain(
                'https://docs.example.com/votes',
            );
        });

        it.each([
            [{ Deprecation: 'true' }, { deprecation: 'true' }],
            [{ Sunset: 'soon' }, { sunset: 'soon' }],
        ])('is emitted for %p alone', async (headers, expected) => {
            adapter.onAny().reply(200, {}, headers);

            await client.get('/a');

            expect(events.map((event) => event.detail)).toEqual([expected]);
        });

        it('is emitted for an error response', async () => {
            adapter.onAny().reply(404, {}, DEPRECATED);

            await client.get('/a').catch(() => {});

            expect(events).toHaveLength(1);
        });

        it.each([
            [
                '<https://d.test/next>; rel="next", <https://d.test/old>; rel="deprecation"',
                'https://d.test/old',
            ],
            [
                '<https://d.test/a,b>; type="text/html"; rel=sunset',
                'https://d.test/a,b',
            ],
            [
                '<https://d.test/s>; rel="sunset", <https://d.test/d>; rel="help deprecation"',
                'https://d.test/d',
            ],
            ['<https://d.test/next>; rel="next"', undefined],
            ['not a link', undefined],
        ])('takes the target from the Link header %s', async (link, target) => {
            adapter.onAny().reply(200, {}, { deprecation: 'true', link });

            await client.get('/a');

            expect(events[0].detail.link).toBe(target);
        });

        it('ignores responses without the headers and third parties', async () => {
            adapter
                .onGet('/a')
                .reply(200, {}, { link: DEPRECATED.link })
                .onGet('https://third-party.test.com/x')
                .reply(200, {}, DEPRECATED);

            await client.get('/a');
            await client.get('https://third-party.test.com/x');

            expect(events).toEqual([]);
            expect(warn).not.toHaveBeenCalled();
        });
    });
});
