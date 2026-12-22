// The Server only grows: a response may carry fields and enum values that this
// SDK version does not know. Every parsing path must take them.
import MockAdapter from 'axios-mock-adapter';
import { apiClient } from '../apiClient';
import {
    fetchStatuses,
    finalSaveSequence,
    postRecordSequenceData,
    prepareRecordSequencePayload,
    profanityCheck,
    recordClicks,
    recordSequence,
    updateRecordClicks,
    updateRecordSequenceData,
    updateRecording,
    updateSequnceIndex,
    deleteRecording,
} from '../RecordService';
import { fetchRecord, fetchSearchResults } from '../SearchService';
import {
    saveStepChanges,
    togglePersonalInfo,
    toggleSkipDuringPlay,
    updateCustomMetadata,
    updateDelayTimeMetadata,
    updateStepName,
    updateStepType,
    updateTooltipMetadata,
    validateStepNameWithProfanity,
} from '../StepEditingService';
import { TranslateService } from '../TranslateService';
import { recordUserClickData } from '../trackingService';
import { getVoteRecord, vote } from '../UserVote';
import { store } from '../../store';
import { clearUserData, setUserData } from '../../store/slices/userSlice';
import { setSearchResults } from '../../store/slices/flowSlice';
import { setSelectedRecordingDetails } from '../../store/slices/recordingSlice';
import { CustomConfig } from '../../config/CustomConfig';
import { CONFIG } from '../../config/constants';
import { StorageUtil } from '../../util/storage';
import { getObjData } from '../../util/node/getObjData';
import { getRecordingName } from '../../util/node/getRecordingName';
import { getRowObject } from '../../util/node/getRowObject';
import { getCurrentPlayItem } from '../../util/playback/getCurrentPlayItem';
import { updateRecordToStore } from '../../util/playback/invokeNode';
import { UDAGetSessionKey } from '../../util/user/UDAGetSessionKey';
import { UDABindAuthenticatedAccount } from '../../util/user/UDABindAuthenticatedAccount';
import type { DigitalAssistantConfiguration } from '../../DigitalAssistantConfiguration';
import type { ErrorLoggerService } from '../ErrorLoggerService';
import type { UDASessionData } from '../../models/UDASessionData';
import type { UserClickNode } from '../../models/RecordingModels';
import type {
    RecordedObjectData,
    RecordedStepMeta,
} from '../../models/RecordedObjectData';

const EXTRA = { addedLater: { nested: [1, 'two'] } };

const step = (id: number) => ({
    id,
    clickednodename: 'Save',
    status: 'ARCHIVED_BY_FUTURE_SERVER',
    objectdata: JSON.stringify({
        node: { nodeName: 'BUTTON' },
        meta: {
            displayText: 'Save',
            selectedElement: { systemTag: 'hologram' },
            ...EXTRA,
        },
        ...EXTRA,
    }),
    ...EXTRA,
});

const SEQUENCE = {
    id: 7,
    name: JSON.stringify(['Create order']),
    isValid: 42,
    isIgnored: 'PENDING_REVIEW',
    deleted: 9,
    status: 'FUTURE_STATUS',
    userclicknodesSet: [step(1), step(2)],
    additionalParams: { ...EXTRA },
    ...EXTRA,
};

describe('Tolerant reader', () => {
    const originalGlobalConfig = window.UDAGlobalConfig;
    let adapter: MockAdapter;

    beforeAll(() => {
        Object.assign(CustomConfig, {
            realm: 'customer-realm',
            clientId: 'customer-client',
        });
        window.UDAGlobalConfig = CustomConfig;
        store.dispatch(setUserData({ id: 'user-1' }));
    });

    beforeEach(() => {
        adapter = new MockAdapter(apiClient.getAxiosInstance());
    });

    afterEach(() => {
        adapter.restore();
    });

    afterAll(() => {
        store.dispatch(clearUserData());
        Object.assign(CustomConfig, { realm: '', clientId: '' });
        window.UDAGlobalConfig = originalGlobalConfig;
    });

    it('keeps unknown statuses and fields in the status list', async () => {
        const statuses = [
            { id: 1, name: 'Published', category: 'sequenceList' },
            { id: 99, name: 'QUARANTINED', category: 'NEW', ...EXTRA },
        ];
        adapter.onGet(/status\/category/).reply(200, statuses);

        await expect(fetchStatuses()).resolves.toEqual(statuses);
    });

    it('reads search results through to rows, state and playback', async () => {
        adapter.onPut(/userclick/).reply(204);
        adapter.onGet(/search/).reply(200, [SEQUENCE]);

        const [result] = await fetchSearchResults({
            keyword: 'order',
            page: 1,
        });

        expect(result).toEqual(SEQUENCE);
        store.dispatch(setSearchResults([result]));
        expect(getRecordingName(result)).toBe('Create order');
        expect(getRowObject(result).sequenceName).toBe('Create order');
        expect(
            getObjData(result.userclicknodesSet?.[0]?.objectdata).meta,
        ).toEqual(expect.objectContaining(EXTRA));

        store.dispatch(setSelectedRecordingDetails(result));
        StorageUtil.setToStore(result, CONFIG.SELECTED_RECORDING, false);
        // An unknown step status is "not completed yet"
        expect(getCurrentPlayItem().index).toBe(0);
        await updateRecordToStore(0);
        expect(getCurrentPlayItem().index).toBe(1);
    });

    it('returns a fetched record with its unknown fields', async () => {
        adapter.onGet(/search\/7/).reply(200, SEQUENCE);

        await expect(fetchRecord({ id: '7' })).resolves.toEqual(SEQUENCE);
    });

    it('saves a recording whose responses carry unknown fields', async () => {
        adapter.onPost(/clickednode/).reply(200, step(3));
        adapter.onPost(/recordsequencedata/).reply(200, SEQUENCE);

        const { response, updatedRecordData } = await finalSaveSequence(
            { name: 'Create order' },
            [{ clickednodename: 'Save' }],
        );

        expect(response).toEqual(SEQUENCE);
        expect(updatedRecordData).toEqual([step(3)]);
    });

    it('passes unknown fields through the other recording calls', async () => {
        const body = { id: 7, result: 'DEFERRED', ...EXTRA };
        adapter.onAny().reply(200, body);

        for (const call of [
            recordClicks({}),
            updateRecordClicks({}),
            updateSequnceIndex(7),
            recordSequence({}),
            updateRecording({}),
            deleteRecording({}),
            recordUserClickData('a-new-click-type'),
            profanityCheck('text'),
        ]) {
            await expect(call).resolves.toEqual(body);
        }
    });

    it('reads vote responses', async () => {
        const record = { id: 1, upvote: 5, voteKind: 'SUPER', ...EXTRA };
        adapter.onGet(/votes/).reply(200, record);
        adapter.onPost(/votes/).reply(200, SEQUENCE);

        await expect(getVoteRecord({ id: 7 })).resolves.toEqual(record);
        await expect(vote({ id: 7 }, 'up')).resolves.toMatchObject({
            data: SEQUENCE,
        });
    });

    it('reads profanity and translation responses', async () => {
        adapter
            .onPost(/ProcessText/)
            .reply(200, { Terms: [{ Term: 'darn', ...EXTRA }], ...EXTRA });
        adapter.onGet(/translate/).reply(200, {
            translations: [{ translatedText: 'hello', ...EXTRA }],
            ...EXTRA,
        });
        const translator = new TranslateService(
            apiClient,
            {
                multilingual: {
                    translate: {
                        provider: 'google',
                        apikey: 'key',
                        apiurl: 'https://translate.test.com/translate',
                    },
                },
            } as unknown as DigitalAssistantConfiguration,
            { error: jest.fn() } as unknown as ErrorLoggerService,
        );

        await expect(
            validateStepNameWithProfanity('darn button', true),
        ).resolves.toMatchObject({ data: { cleanedValue: 'button' } });
        await expect(translator.translateText('hola', 'es')).resolves.toBe(
            'hello',
        );
    });

    it('reads the session and account responses', async () => {
        adapter.onGet(/getsessionkey/).reply(200, 'session-key');
        adapter.onPost(/checkauthid/).reply(200, {
            id: 3,
            authsource: 'a-new-source',
            ...EXTRA,
        });
        adapter.onPost(/user\/token/).reply(200, { token: 't', ...EXTRA });
        adapter.onPost(/checkusersession/).reply(200, { id: 4, ...EXTRA });
        const sessionData = {
            authData: { id: 'user-1', email: 'user@test.com', token: '' },
            authenticationSource: 'keycloak',
            sessionKey: '',
        } as unknown as UDASessionData;

        await UDAGetSessionKey(sessionData);
        await UDABindAuthenticatedAccount(sessionData);

        expect(sessionData.sessionKey).toBe('session-key');
        expect(sessionData.authData.token).toBe('t');
    });

    it('rejects with a readable error for an unknown problem type', async () => {
        const problem = {
            type: 'https://docs.example.com/errors/quota-exceeded',
            status: 418,
            ...EXTRA,
        };
        adapter.onGet('/search').reply(418, problem);

        await expect(apiClient.get('/search')).rejects.toMatchObject({
            status: 418,
            data: problem,
            problem,
        });
    });
});

describe('Tolerant reader: typed recording and step-editing models', () => {
    const originalGlobalConfig = window.UDAGlobalConfig;
    let adapter: MockAdapter;

    beforeAll(() => {
        Object.assign(CustomConfig, {
            realm: 'customer-realm',
            clientId: 'customer-client',
        });
        window.UDAGlobalConfig = CustomConfig;
        store.dispatch(setUserData({ id: 'user-1' }));
    });

    beforeEach(() => {
        adapter = new MockAdapter(apiClient.getAxiosInstance());
    });

    afterEach(() => {
        adapter.restore();
    });

    afterAll(() => {
        store.dispatch(clearUserData());
        Object.assign(CustomConfig, { realm: '', clientId: '' });
        window.UDAGlobalConfig = originalGlobalConfig;
    });

    const parse = (objectdata: unknown) =>
        JSON.parse(objectdata as string) as RecordedObjectData & {
            meta: RecordedStepMeta;
        };

    describe('step editing keeps what it does not know', () => {
        const recorded = (): UserClickNode[] => [
            step(1),
            // No objectdata at all
            { id: 2, clickednodename: 'Cancel', ...EXTRA },
            // objectdata without meta, and with a meta that is not an object
            { id: 3, objectdata: JSON.stringify({ node: {}, ...EXTRA }) },
            { id: 4, objectdata: JSON.stringify({ meta: 'broken' }) },
            // Not JSON at all
            { id: 5, objectdata: 'not json' },
        ];

        it('updates one metadata key and keeps unknown fields at every level', () => {
            const [first] = updateCustomMetadata(recorded(), 0, 'tone', 'warm');
            const data = parse(first.objectdata);

            expect(data.meta).toEqual(
                expect.objectContaining({
                    ...EXTRA,
                    displayText: 'Save',
                    tone: 'warm',
                    selectedElement: { systemTag: 'hologram' },
                }),
            );
            expect(data.addedLater).toEqual(EXTRA.addedLater);
            expect(first.addedLater).toEqual(EXTRA.addedLater);
            expect(first.status).toBe('ARCHIVED_BY_FUTURE_SERVER');
        });

        it.each([
            ['no objectdata', 1],
            ['objectdata without meta', 2],
            ['objectdata that is not JSON', 4],
        ])('names a step with %s', (_label, index) => {
            const updated = updateStepName(recorded(), index, 'Renamed');

            expect(parse(updated[index].objectdata).meta.displayText).toBe(
                'Renamed',
            );
            expect(updated[index].id).toBe(index + 1);
            if (index === 2) {
                expect(parse(updated[index].objectdata).addedLater).toEqual(
                    EXTRA.addedLater,
                );
            }
        });

        it('leaves a step with a meta that is not an object unchanged', () => {
            const consoleError = jest
                .spyOn(console, 'error')
                .mockImplementation(() => undefined);
            const before = recorded();

            const updated = updateStepName(before, 3, 'Renamed');

            expect(updated).toEqual(recorded());
            consoleError.mockRestore();
        });

        it('toggles flags, tooltip and delay on steps with unknown fields', () => {
            let data = recorded();
            data = toggleSkipDuringPlay(data, 0);
            data = togglePersonalInfo(data, 0);
            const tooltip = updateTooltipMetadata(data, 0, 'Hint');
            const delay = updateDelayTimeMetadata(tooltip.data ?? [], 0, '2.5');

            expect(tooltip.success).toBe(true);
            expect(delay.success).toBe(true);
            const meta = parse(delay.data?.[0].objectdata).meta;
            expect(meta).toEqual(
                expect.objectContaining({
                    ...EXTRA,
                    skipDuringPlay: true,
                    isPersonal: true,
                    tooltipInfo: 'Hint',
                    slowPlaybackTime: 2.5,
                }),
            );
        });

        it('sets and clears the selected element type without losing other fields', () => {
            const highlighted = updateStepType(recorded(), 0, 'Highlight');
            expect(
                parse(highlighted[0].objectdata).meta.selectedElement,
            ).toEqual({ systemTag: 'highlight' });
            expect(parse(highlighted[0].objectdata).meta.addedLater).toEqual(
                EXTRA.addedLater,
            );

            const element = JSON.stringify({
                inputElement: ['a', 'b'],
                systemTag: 'dropDowns',
                futureKey: { deep: true },
            });
            const typed = updateStepType(recorded(), 1, element);
            expect(parse(typed[1].objectdata).meta.selectedElement).toEqual(
                JSON.parse(element),
            );

            // Link clears only the system tag; an unknown field keeps the element
            const linked = updateStepType(typed, 1, 'Link');
            expect(parse(linked[1].objectdata).meta.selectedElement).toEqual({
                inputElement: ['a', 'b'],
                futureKey: { deep: true },
            });
            const unlinked = updateStepType(recorded(), 0, 'Link');
            expect(
                parse(unlinked[0].objectdata).meta.selectedElement,
            ).toBeUndefined();
        });

        it('saves step changes without a backend call outside update mode', async () => {
            const result = await saveStepChanges({
                recordData: recorded(),
                index: 0,
                stepEditValue: 'Pay',
                isUpdateMode: false,
            });

            expect(result.success).toBe(true);
            expect(adapter.history.post).toHaveLength(0);
            const saved = result.data?.[0];
            expect(saved?.clickednodename).toBe('Pay');
            expect(parse(saved?.objectdata).meta).toEqual(
                expect.objectContaining({ ...EXTRA, displayText: 'Pay' }),
            );
            expect(saved?.addedLater).toEqual(EXTRA.addedLater);
        });

        it('saves step changes in update mode whatever the Server returns', async () => {
            adapter
                .onPost(/updateclickednode/)
                .reply(200, { id: 1, rejected: 'FUTURE', ...EXTRA });
            adapter.onPost(/reindex/).reply(200, { queued: true, ...EXTRA });

            const result = await saveStepChanges({
                recordData: recorded(),
                index: 1,
                stepEditValue: 'Cancel order',
                isUpdateMode: true,
                recordingId: 7,
                slowPlaybackTime: 4,
                skipDuringPlay: false,
                isPersonal: false,
                tooltipInfo: 'Careful',
            });

            expect(result.success).toBe(true);
            const sent = JSON.parse(adapter.history.post[0].data);
            expect(sent.id).toBe(2);
            expect(sent.addedLater).toEqual(EXTRA.addedLater);
            expect(parse(sent.objectdata).meta).toEqual({
                displayText: 'Cancel order',
                originalLabel: 'Cancel',
                slowPlaybackTime: 4,
                skipDuringPlay: false,
                isPersonal: false,
                tooltipInfo: 'Careful',
            });
        });

        it('reports a failed update instead of throwing', async () => {
            adapter.onPost(/updateclickednode/).reply(500, { future: true });

            await expect(
                saveStepChanges({
                    recordData: recorded(),
                    index: 0,
                    stepEditValue: 'Pay',
                    isUpdateMode: true,
                    recordingId: 7,
                }),
            ).resolves.toEqual({
                success: false,
                error: 'Failed to update record in backend',
            });
        });
    });

    describe('recording payloads', () => {
        it('prepares a payload from a bare request and keeps unknown fields', async () => {
            // Nothing is stored yet: the storage reader logs and returns null
            const consoleError = jest
                .spyOn(console, 'error')
                .mockImplementation(() => undefined);
            const bare = await prepareRecordSequencePayload({});
            consoleError.mockRestore();
            expect(bare).toEqual(
                expect.objectContaining({
                    isIgnored: 0,
                    isValid: 1,
                    userclicknodelist: '',
                    userclicknodesSet: [],
                }),
            );

            const rich = await prepareRecordSequencePayload({
                name: 'Create order',
                domain: 'example.com',
                userclicknodesSet: [step(1), step(2)],
                additionalParams: { slowPlaybackTime: '2', ...EXTRA },
                ...EXTRA,
            });
            expect(rich.userclicknodelist).toBe('1,2');
            expect(rich.addedLater).toEqual(EXTRA.addedLater);
            expect(rich.additionalParams).toEqual({
                slowPlaybackTime: '2',
                ...EXTRA,
            });
            expect(rich.userclicknodesSet).toEqual([step(1), step(2)]);
        });

        it('posts and updates a sequence whose responses carry unknown fields', async () => {
            adapter.onPost(/recordsequencedata/).reply(200, SEQUENCE);

            await expect(
                postRecordSequenceData({
                    name: 'Create order',
                    domain: 'example.com',
                    userclicknodesSet: [step(1)],
                }),
            ).resolves.toEqual(SEQUENCE);
            await expect(
                updateRecordSequenceData({
                    id: 7,
                    domain: 'example.com',
                    userclicknodesSet: [step(1)],
                }),
            ).resolves.toEqual(SEQUENCE);

            const sent = JSON.parse(adapter.history.post[0].data);
            expect(sent.usersessionid).toBe('user-1');
            expect(sent.userclicknodesSet).toHaveLength(1);
        });

        it('saves a recording whose steps already have ids without extra calls', async () => {
            adapter.onPost(/recordsequencedata/).reply(200, {});

            const { response, updatedRecordData } = await finalSaveSequence(
                { name: 'Create order' },
                [{ id: 9, ...EXTRA }],
            );

            expect(response).toEqual({});
            expect(updatedRecordData).toEqual([{ id: 9, ...EXTRA }]);
            expect(adapter.history.post).toHaveLength(1);
        });

        it('stops the final save when the Server answers a step without an id', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            adapter.onPost(/clickednode/).reply(200, { ...EXTRA });

            await expect(
                finalSaveSequence({ name: 'Create order' }, [
                    { clickednodename: 'Save' },
                ]),
            ).rejects.toThrow('Failed to record click at index 0');
            expect(adapter.history.post).toHaveLength(1);
            (console.error as jest.Mock).mockRestore();
        });
    });

    describe('search', () => {
        it('reads results that omit every optional field', async () => {
            adapter.onGet(/search/).reply(200, [{}, { id: 3 }]);

            await expect(
                fetchSearchResults({ domain: 'example.com', page: 0 }),
            ).resolves.toEqual([{}, { id: 3 }]);
        });

        it('sends additionalParams as text or as an object and reads unknown fields back', async () => {
            adapter.onGet(/search\/withPermissions/).reply(200, [SEQUENCE]);

            for (const additionalParams of [
                JSON.stringify({ role: 'admin' }),
                { role: 'admin' } as unknown as string,
            ]) {
                await expect(
                    fetchSearchResults({
                        domain: 'example.com',
                        page: 0,
                        additionalParams,
                    }),
                ).resolves.toEqual([SEQUENCE]);
            }
            expect(adapter.history.get).toHaveLength(2);
        });

        it('reads a fetched record that omits every optional field', async () => {
            adapter.onGet(/search\/8/).reply(200, {});

            await expect(
                fetchRecord({ id: '8', domain: 'example.com' }),
            ).resolves.toEqual({});
        });
    });
});
