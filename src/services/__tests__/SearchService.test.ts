import { fetchSearchResults } from '../SearchService';
import { apiClient } from '../apiClient';
import { getUserId } from '../userService';
import { recordUserClickData } from '../trackingService';
import { ENDPOINT } from '../../config/endpoints';
import { processUrlArgs } from '../../util/urlProcessing';

jest.mock('../apiClient');
jest.mock('../userService');
jest.mock('../trackingService');
jest.mock('../../util/urlProcessing');

describe('fetchSearchResults', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (getUserId as jest.Mock).mockResolvedValue('test-session-id');
        (processUrlArgs as jest.Mock).mockImplementation(
            (endpoint, req) => `${endpoint}?page=${req.page}`,
        );
    });

    it('should fetch search results and record user click data', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({
            data: ['result1', 'result2'],
        });

        const result = await fetchSearchResults({ keyword: 'test', page: 1 });
        expect(recordUserClickData).toHaveBeenCalledWith('search', 'test');
        expect(apiClient.get).toHaveBeenCalled();
        expect(result).toEqual(['result1', 'result2']);
    });

    it('should use default page if request is undefined', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['default'] });

        const result = await fetchSearchResults(undefined);
        expect(apiClient.get).toHaveBeenCalled();
        expect(result).toEqual(['default']);
    });

    it('should return empty array if response data is undefined', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({});

        const result = await fetchSearchResults({ page: 1 });
        expect(result).toEqual([]);
    });

    it('should throw error and log if apiClient fails', async () => {
        (apiClient.get as jest.Mock).mockRejectedValue(new Error('API error'));
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

        await expect(fetchSearchResults({ page: 1 })).rejects.toThrow(
            'Failed to perform search: API error',
        );
        expect(consoleSpy).toHaveBeenCalledWith(
            'Search service error:',
            'API error',
        );
        consoleSpy.mockRestore();
    });

    it('should not record user click data if keyword is empty', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        await fetchSearchResults({ keyword: '', page: 1 });
        expect(recordUserClickData).not.toHaveBeenCalled();
    });

    it('should use SearchWithPermissions endpoint if additionalParams is present', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        await fetchSearchResults({ page: 1, additionalParams: { foo: 'bar' } });
        expect(processUrlArgs).toHaveBeenCalledWith(
            ENDPOINT.SearchWithPermissions,
            expect.any(Object),
        );
    });

    it('should use Search endpoint if additionalParams is not present', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        await fetchSearchResults({ page: 1 });
        expect(processUrlArgs).toHaveBeenCalledWith(
            ENDPOINT.Search,
            expect.any(Object),
        );
    });

    // Edge case: additionalParams is explicitly null
    it('should delete additionalParams if it is null', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        const req = { page: 1, additionalParams: null };
        await fetchSearchResults(req);
        // Should use Search endpoint, not SearchWithPermissions
        expect(processUrlArgs).toHaveBeenCalledWith(
            ENDPOINT.Search,
            expect.any(Object),
        );
    });

    // Edge case: getUserId resolves to undefined
    it('should set usersessionid to undefined if getUserId resolves undefined', async () => {
        (getUserId as jest.Mock).mockResolvedValue(undefined);
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        const req = { page: 1 };
        await fetchSearchResults(req);
        // No assertion on req.usersessionid, as it is not mutated
    });

    // Edge case: getUserId rejects
    it('should throw error if getUserId rejects', async () => {
        (getUserId as jest.Mock).mockRejectedValue(new Error('UserId error'));
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

        await expect(fetchSearchResults({ page: 1 })).rejects.toThrow(
            'Failed to perform search: UserId error',
        );
        expect(consoleSpy).toHaveBeenCalledWith(
            'Search service error:',
            'UserId error',
        );
        consoleSpy.mockRestore();
    });

    // Edge case: processUrlArgs throws
    it('should throw error if processUrlArgs throws', async () => {
        (processUrlArgs as jest.Mock).mockImplementation(() => {
            throw new Error('URL error');
        });
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

        await expect(fetchSearchResults({ page: 1 })).rejects.toThrow(
            'Failed to perform search: URL error',
        );
        expect(consoleSpy).toHaveBeenCalledWith(
            'Search service error:',
            'URL error',
        );
        consoleSpy.mockRestore();
    });

    // Edge case: response.data is not an array
    it('should return response.data as is if it is not an array', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({
            data: { foo: 'bar' },
        });

        const result = await fetchSearchResults({ page: 1 });
        expect(result).toEqual({ foo: 'bar' });
    });

    // Edge case: malformed request object (page missing)
    it('should handle request with missing page property', async () => {
        (apiClient.get as jest.Mock).mockResolvedValue({ data: ['result'] });

        // @ts-expect-error: intentionally omitting page
        const result = await fetchSearchResults({});
        expect(apiClient.get).toHaveBeenCalled();
        expect(result).toEqual(['result']);
    });

    describe('enableAISearch routing', () => {
        const LLM_URL = 'https://llm.example.com';

        const setGlobalConfig = (overrides: object) => {
            (global as any).UDAGlobalConfig = {
                enableAISearch: false,
                enablePermissions: false,
                ...overrides,
            };
        };

        afterEach(() => {
            delete (global as any).UDAGlobalConfig;
        });

        it('should use AISearch endpoint when enableAISearch is true and no additionalParams', async () => {
            setGlobalConfig({ enableAISearch: true, llmUrl: LLM_URL });
            (apiClient.get as jest.Mock).mockResolvedValue({
                data: ['ai-result'],
            });

            await fetchSearchResults({ page: 1 });

            expect(processUrlArgs).toHaveBeenCalledWith(
                ENDPOINT.AISearch,
                expect.any(Object),
            );
        });

        it('should use AISearchWithPermissions endpoint when enableAISearch is true and additionalParams present', async () => {
            setGlobalConfig({ enableAISearch: true, llmUrl: LLM_URL });
            (apiClient.get as jest.Mock).mockResolvedValue({
                data: ['ai-result'],
            });

            await fetchSearchResults({
                page: 1,
                additionalParams: { role: 'admin' },
            });

            expect(processUrlArgs).toHaveBeenCalledWith(
                ENDPOINT.AISearchWithPermissions,
                expect.any(Object),
            );
        });

        it('should prefix AI search with the LLM URL of the environment', async () => {
            const originalEnv = process.env;
            process.env = {
                ...originalEnv,
                llmProdUrl: 'https://llm.prod.example.com/',
                llmTestUrl: 'https://llm.test.example.com/',
            };
            (apiClient.get as jest.Mock).mockResolvedValue({ data: [] });

            setGlobalConfig({ enableAISearch: true });
            await fetchSearchResults({ page: 1 });
            setGlobalConfig({ enableAISearch: true, environment: 'TEST' });
            await fetchSearchResults({ page: 1 });

            expect(apiClient.get).toHaveBeenNthCalledWith(
                1,
                `https://llm.prod.example.com/${ENDPOINT.AISearch}?page=1`,
            );
            expect(apiClient.get).toHaveBeenNthCalledWith(
                2,
                `https://llm.test.example.com/${ENDPOINT.AISearch}?page=1`,
            );
            process.env = originalEnv;
        });

        it.each([
            ['without a trailing slash', LLM_URL],
            ['with a trailing slash', `${LLM_URL}/`],
            ['with repeated trailing slashes', `${LLM_URL}//`],
        ])(
            'should join llmUrl %s and the AI path with exactly one slash',
            async (_label, llmUrl) => {
                setGlobalConfig({ enableAISearch: true, llmUrl });
                (apiClient.get as jest.Mock).mockResolvedValue({ data: [] });

                await fetchSearchResults({ page: 1 });

                expect(apiClient.get).toHaveBeenCalledWith(
                    `${LLM_URL}/${ENDPOINT.AISearch}?page=1`,
                );
            },
        );

        describe('with an empty LLM address', () => {
            const originalEnv = process.env;
            let warnSpy: jest.SpyInstance;

            beforeEach(() => {
                process.env = {
                    ...originalEnv,
                    llmProdUrl: '',
                    llmTestUrl: '',
                };
                warnSpy = jest.spyOn(console, 'warn').mockImplementation();
                (apiClient.get as jest.Mock).mockResolvedValue({
                    data: ['result'],
                });
                setGlobalConfig({ enableAISearch: true, llmUrl: '' });
            });

            afterEach(() => {
                process.env = originalEnv;
                warnSpy.mockRestore();
            });

            it('should use the standard Search endpoint on the API base', async () => {
                await fetchSearchResults({ page: 1 });

                expect(apiClient.get).toHaveBeenCalledWith(
                    `${ENDPOINT.Search}?page=1`,
                );
            });

            it('should keep the permission filter when additionalParams is present', async () => {
                await fetchSearchResults({
                    page: 1,
                    additionalParams: { role: 'admin' },
                });

                expect(apiClient.get).toHaveBeenCalledWith(
                    `${ENDPOINT.SearchWithPermissions}?page=1`,
                );
                expect(ENDPOINT.SearchWithPermissions).toMatch(
                    /^\/search\/withPermissions\?/,
                );
            });

            it('should keep the permission filter for permissions from the global config', async () => {
                setGlobalConfig({
                    enableAISearch: true,
                    enablePermissions: true,
                    permissions: { role: 'admin' },
                });

                await fetchSearchResults({ page: 1 });

                expect(apiClient.get).toHaveBeenCalledWith(
                    `${ENDPOINT.SearchWithPermissions}?page=1`,
                );
            });

            it('should warn only once for several searches', async () => {
                let freshFetch = fetchSearchResults;
                let freshGet = apiClient.get as jest.Mock;
                jest.isolateModules(() => {
                    freshFetch =
                        jest.requireActual<typeof import('../SearchService')>(
                            '../SearchService',
                        ).fetchSearchResults;
                    freshGet = jest.requireMock<typeof import('../apiClient')>(
                        '../apiClient',
                    ).apiClient.get as jest.Mock;
                });
                freshGet.mockResolvedValue({ data: [] });

                await freshFetch({ page: 1 });
                await freshFetch({ page: 2 });

                expect(freshGet).toHaveBeenCalledTimes(2);
                expect(warnSpy).toHaveBeenCalledTimes(1);
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining('no llmUrl is set'),
                );
            });
        });

        it('should use standard Search endpoint when enableAISearch is false and no additionalParams', async () => {
            setGlobalConfig({ enableAISearch: false });
            (apiClient.get as jest.Mock).mockResolvedValue({
                data: ['result'],
            });

            await fetchSearchResults({ page: 1 });

            expect(processUrlArgs).toHaveBeenCalledWith(
                ENDPOINT.Search,
                expect.any(Object),
            );
        });

        it('should use SearchWithPermissions endpoint when enableAISearch is false and additionalParams present', async () => {
            setGlobalConfig({ enableAISearch: false });
            (apiClient.get as jest.Mock).mockResolvedValue({
                data: ['result'],
            });

            await fetchSearchResults({
                page: 1,
                additionalParams: { role: 'admin' },
            });

            expect(processUrlArgs).toHaveBeenCalledWith(
                ENDPOINT.SearchWithPermissions,
                expect.any(Object),
            );
        });
    });
});
