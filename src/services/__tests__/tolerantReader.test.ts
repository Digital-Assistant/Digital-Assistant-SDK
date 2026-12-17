// The Server only grows: a response may carry fields and enum values that this
// SDK version does not know. Every parsing path must take them.
import MockAdapter from 'axios-mock-adapter';
import { apiClient } from '../apiClient';
import {
    fetchStatuses,
    finalSaveSequence,
    profanityCheck,
    recordClicks,
    recordSequence,
    updateRecordClicks,
    updateRecording,
    updateSequnceIndex,
    deleteRecording,
} from '../RecordService';
import { fetchRecord, fetchSearchResults } from '../SearchService';
import { validateStepNameWithProfanity } from '../StepEditingService';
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
