import {
    recordClicks,
    updateRecordClicks,
    updateSequnceIndex,
    recordSequence,
    userClick,
    deleteRecording,
    updateRecording,
    fetchStatuses,
    profanityCheck,
    prepareRecordSequencePayload,
    postRecordSequenceData,
    updateRecordSequenceData,
    finalSaveSequence,
} from '../RecordService';
import { apiClient } from '../apiClient';
import { getSessionKey, getUserId } from '../userService';
import { ENDPOINT } from '../../config/endpoints';
import { processUrlArgs } from '../../util/urlProcessing';
import { StorageUtil } from '../../util/storage';

jest.mock('../apiClient');
jest.mock('../userService');
jest.mock('../../util/urlProcessing');
jest.mock('../../util/storage');

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const mockPut = apiClient.put as jest.Mock;

describe('RecordService (core)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('recordClicks', () => {
        it('posts payload with sessionid and returns data', async () => {
            (getSessionKey as jest.Mock).mockResolvedValue('sess-123');
            mockPost.mockResolvedValue({ data: { ok: true } });

            const payload = { foo: 'bar' } as any;
            const result = await recordClicks(payload);

            expect(getSessionKey).toHaveBeenCalled();
            expect(mockPost).toHaveBeenCalledWith(ENDPOINT.Record, {
                foo: 'bar',
                sessionid: 'sess-123',
            });
            expect(result).toEqual({ ok: true });
        });
    });

    describe('updateRecordClicks', () => {
        it('posts to UpdateRecord and returns data', async () => {
            (getSessionKey as jest.Mock).mockResolvedValue('sess-123');
            (getUserId as jest.Mock).mockResolvedValue('user-456');
            mockPost.mockResolvedValue({ data: { updated: 1 } });
            const req = { id: 5 } as any;
            const res = await updateRecordClicks(req);
            expect(mockPost).toHaveBeenCalledWith(ENDPOINT.UpdateRecord, {
                id: 5,
                sessionid: 'sess-123',
                usersessionid: 'user-456',
            });
            expect(res).toEqual({ updated: 1 });
        });
    });

    describe('updateSequnceIndex', () => {
        it('posts to updateSequenceIndex/id and returns data', async () => {
            mockPost.mockResolvedValue({ data: { reindexed: true } });
            const res = await updateSequnceIndex(42);
            expect(mockPost).toHaveBeenCalledWith(
                ENDPOINT.updateSequenceIndex + '42',
            );
            expect(res).toEqual({ reindexed: true });
        });
    });

    describe('recordSequence', () => {
        it('throws when request is missing', async () => {
            // @ts-expect-error intentionally missing request
            await expect(recordSequence()).rejects.toThrow(
                'Request object is required',
            );
        });

        it('throws when user id is not available', async () => {
            (getUserId as jest.Mock).mockResolvedValue(null);
            await expect(recordSequence({ a: 1 })).rejects.toThrow(
                'User session ID could not be retrieved',
            );
        });

        it('posts request with usersessionid and returns data', async () => {
            (getUserId as jest.Mock).mockResolvedValue('user-9');
            mockPost.mockResolvedValue({ data: { saved: true } });
            const res = await recordSequence({ k: 'v' });
            expect(mockPost).toHaveBeenCalledWith(ENDPOINT.RecordSequence, {
                k: 'v',
                usersessionid: 'user-9',
            });
            expect(res).toEqual({ saved: true });
        });
    });

    describe('userClick', () => {
        it('throws when request is missing', async () => {
            // @ts-expect-error intentionally testing missing request
            await expect(userClick()).rejects.toThrow(
                'Request object is required',
            );
        });

        it('puts request with usersessionid and returns data', async () => {
            (getUserId as jest.Mock).mockResolvedValue('u-7');
            mockPut.mockResolvedValue({ data: { ok: 1 } });
            const res = await userClick({ clickedname: 'abc' });
            expect(mockPut).toHaveBeenCalledWith(ENDPOINT.UserClick, {
                clickedname: 'abc',
                usersessionid: 'u-7',
            });
            expect(res).toEqual({ ok: 1 });
        });
    });

    describe('deleteRecording', () => {
        it('throws when request is missing', async () => {
            // @ts-expect-error intentionally testing missing request
            await expect(deleteRecording()).rejects.toThrow(
                'Request object is required',
            );
        });

        it('posts to DeleteSequence with usersessionid', async () => {
            (getUserId as jest.Mock).mockResolvedValue('user-x');
            mockPost.mockResolvedValue({ data: { deleted: true } });
            const req = { id: 1 };
            const res = await deleteRecording(req as any);
            expect(mockPost).toHaveBeenCalledWith(ENDPOINT.DeleteSequence, {
                id: 1,
                usersessionid: 'user-x',
            });
            expect(res).toEqual({ deleted: true });
        });
    });

    describe('updateRecording', () => {
        it('throws when request is missing', async () => {
            // @ts-expect-error intentionally testing missing request
            await expect(updateRecording()).rejects.toThrow(
                'Request object is required',
            );
        });

        it('posts to updateRecordSequence with usersessionid', async () => {
            (getUserId as jest.Mock).mockResolvedValue('user-y');
            mockPost.mockResolvedValue({ data: { updated: true } });
            const req = { id: 3 };
            const res = await updateRecording(req as any);
            expect(mockPost).toHaveBeenCalledWith(
                ENDPOINT.updateRecordSequence,
                { id: 3, usersessionid: 'user-y' },
            );
            expect(res).toEqual({ updated: true });
        });
    });

    describe('fetchStatuses', () => {
        beforeEach(() => {
            (processUrlArgs as jest.Mock).mockImplementation(
                (endpoint: string, req: any) => `${endpoint}:${req.category}`,
            );
        });

        it('throws when category missing', async () => {
            // @ts-expect-error intentionally testing missing category
            await expect(fetchStatuses({})).rejects.toThrow(
                'Category is required',
            );
        });

        it('gets from processed URL and returns data', async () => {
            mockGet.mockResolvedValue({ data: [{ id: 1 }] });
            const res = await fetchStatuses({ category: 'sequenceList' });
            expect(processUrlArgs).toHaveBeenCalledWith(ENDPOINT.statuses, {
                category: 'sequenceList',
            });
            expect(mockGet).toHaveBeenCalledWith(
                `${ENDPOINT.statuses}:sequenceList`,
            );
            expect(res).toEqual([{ id: 1 }]);
        });

        it('caches the result and returns the same promise for subsequent calls', async () => {
            mockGet.mockClear();
            mockGet.mockResolvedValue({ data: [{ id: 1 }] });

            // Call multiple times
            const p1 = fetchStatuses({ category: 'cached' });
            const p2 = fetchStatuses({ category: 'cached' });

            const [res1, res2] = await Promise.all([p1, p2]);

            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(res1).toEqual([{ id: 1 }]);
            expect(res2).toEqual([{ id: 1 }]);
            expect(res1).toBe(res2); // Should be the same object if cached correctly
        });
    });

    describe('profanityCheck', () => {
        it('throws when request missing', async () => {
            // @ts-expect-error intentionally testing missing request
            await expect(profanityCheck()).rejects.toThrow(
                'Request object is required',
            );
        });

        it('posts request body to endpoint with headers and returns data', async () => {
            mockPost.mockResolvedValue({ data: { clean: true } });
            const body = { text: 'hello' };
            const res = await profanityCheck(body as any);
            expect(mockPost).toHaveBeenCalledWith(
                ENDPOINT.ProfanityCheck,
                body,
                expect.objectContaining({
                    headers: expect.objectContaining({
                        'Content-Type': 'text/plain',
                    }),
                }),
            );
            expect(res).toEqual({ clean: true });
        });
    });
});

// New tests for migrated sequence payload helpers

describe('prepareRecordSequencePayload (core)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // Set the URL used by fetchDomain's window.location.host fallback.
        // jsdom's `window.location` is non-configurable; use the exposed jsdom instance.
        (global as any).jsdom.reconfigure({ url: 'http://test.local/' });
    });

    it('uses provided userclicknodesSet override and preserves domain in request', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue([{ id: 1 }]); // should be ignored due to override
        const res = await prepareRecordSequencePayload({
            domain: 'my.com',
            userclicknodesSet: [{ id: 10 }, { id: 11 }],
            extra: 'x',
        } as any);

        expect(res.domain).toBe('my.com');
        expect(res.isIgnored).toBe(0);
        expect(res.isValid).toBe(1);
        expect(res.userclicknodelist).toBe('10,11');
        expect(res.userclicknodesSet).toEqual([{ id: 10 }, { id: 11 }]);
        expect(res.extra).toBe('x');
    });

    it('falls back to storage when userclicknodesSet not provided and uses window.location.host for domain', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue([
            { id: 5 },
            { id: 8 },
        ]);

        const res = await prepareRecordSequencePayload({} as any);

        expect(res.domain).toBe('test.local');
        expect(res.userclicknodelist).toBe('5,8');
        expect(res.userclicknodesSet).toEqual([{ id: 5 }, { id: 8 }]);
    });

    it('throws when request is missing', async () => {
        // @ts-expect-error intentionally testing missing request
        await expect(prepareRecordSequencePayload()).rejects.toThrow(
            'Request object is required',
        );
    });
});

describe('postRecordSequenceData and updateRecordSequenceData (core)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (getUserId as jest.Mock).mockResolvedValue('user-1');
        (global as any).jsdom.reconfigure({ url: 'http://host.local/' });
    });

    it('postRecordSequenceData builds payload via prepareRecordSequencePayload and posts to RecordSequence', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue([{ id: 2 }]);
        (apiClient.post as jest.Mock).mockResolvedValue({ data: { ok: true } });

        const req = { domain: 'd.com' } as any;
        const res = await postRecordSequenceData(req);

        expect(apiClient.post).toHaveBeenCalledWith(
            ENDPOINT.RecordSequence,
            expect.objectContaining({
                domain: 'd.com',
                userclicknodelist: '2',
                usersessionid: 'user-1',
                isIgnored: 0,
                isValid: 1,
            }),
        );
        expect(res).toEqual({ ok: true });
    });

    it('updateRecordSequenceData builds payload and posts to RecordSequence', async () => {
        (StorageUtil.get as jest.Mock).mockResolvedValue([{ id: 9 }]);
        (apiClient.post as jest.Mock).mockResolvedValue({
            data: { updated: true },
        });

        const res = await updateRecordSequenceData({} as any);

        expect(apiClient.post).toHaveBeenCalledWith(
            ENDPOINT.RecordSequence,
            expect.objectContaining({
                userclicknodelist: '9',
                usersessionid: 'user-1',
            }),
        );
        expect(res).toEqual({ updated: true });
    });

    it('throws when request is missing for postRecordSequenceData', async () => {
        // @ts-expect-error intentionally testing missing request
        await expect(postRecordSequenceData()).rejects.toThrow(
            'Request object is required',
        );
    });

    it('throws when request is missing for updateRecordSequenceData', async () => {
        // @ts-expect-error intentionally testing missing request
        await expect(updateRecordSequenceData()).rejects.toThrow(
            'Request object is required',
        );
    });
});

describe('finalSaveSequence (core)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (getUserId as jest.Mock).mockResolvedValue('user-1');
    });

    it('saves unsaved clicks and then the final sequence', async () => {
        const recordData = [{ id: '101', name: 'Saved' }, { name: 'Unsaved' }];
        const request = { name: 'New Sequence' };

        // Mock recordClicks for the unsaved item
        mockPost.mockImplementation((url, payload) => {
            if (url === ENDPOINT.Record) {
                return Promise.resolve({ data: { id: '102', ...payload } });
            }
            if (url === ENDPOINT.RecordSequence) {
                return Promise.resolve({ data: { success: true } });
            }
            return Promise.reject(new Error('Unknown URL'));
        });

        const onProgress = jest.fn();
        const result = await finalSaveSequence(request, recordData, onProgress);

        // Should have called recordClicks for the unsaved item
        expect(mockPost).toHaveBeenCalledWith(
            ENDPOINT.Record,
            expect.objectContaining({ name: 'Unsaved' }),
        );

        // Should have called recordSequence with both items (updated)
        expect(mockPost).toHaveBeenCalledWith(
            ENDPOINT.RecordSequence,
            expect.objectContaining({
                name: 'New Sequence',
                userclicknodelist: '101,102',
                usersessionid: 'user-1',
            }),
        );

        expect(result.updatedRecordData[1].id).toBe('102');
        expect(result.response.success).toBe(true);
        expect(onProgress).toHaveBeenCalled();
    });

    it('handles error in individual click save', async () => {
        const recordData = [{ name: 'Unsaved' }];
        mockPost.mockRejectedValueOnce(new Error('Click save failed'));

        await expect(finalSaveSequence({}, recordData)).rejects.toThrow(
            'Click save failed',
        );
    });
});
