import { apiClient } from './apiClient';
import { ENDPOINT } from '../config/endpoints';
import { getSessionKey, getUserId } from './userService';
import { processUrlArgs } from '../util/urlProcessing';
import { StorageUtil } from '../util/storage';
import { CONFIG } from '../config/constants';
import {
    startRecording,
    cancelRecording,
} from '../util/recording/recordingLifecycle';
import { fetchDomain } from '../util/fetchDomain';
import type {
    ClickTrackRequest,
    FetchStatusesRequest,
    FinalSaveSequenceResult,
    ProfanityCheckResponse,
    SequenceList,
    SequencePayloadInput,
    StatusRecord,
    StepRecordInput,
    UserClickNode,
} from '../models/RecordingModels';

/**
 * Core RecordService
 *
 * Framework-agnostic HTTP methods related to recording flows. This module contains
 * only network/parameter shaping logic and must not access window/document or DOM.
 */

export const recordClicks = async <T extends StepRecordInput = UserClickNode>(
    request: T = {} as T,
): Promise<UserClickNode> => {
    const sessionId = await getSessionKey();
    const usersessionid = await getUserId();
    const payload = {
        ...request,
        sessionid: sessionId || request.sessionid,
        usersessionid: usersessionid || request.usersessionid,
    };
    const response = await apiClient.post<UserClickNode>(
        ENDPOINT.Record,
        payload,
    );
    return response.data;
};

export const updateRecordClicks = async <
    T extends StepRecordInput = UserClickNode,
>(
    request: T = {} as T,
): Promise<UserClickNode> => {
    const sessionId = await getSessionKey();
    const usersessionid = await getUserId();
    const payload = {
        ...request,
        sessionid: sessionId || request.sessionid,
        usersessionid: usersessionid || request.usersessionid,
    };
    const response = await apiClient.post<UserClickNode>(
        ENDPOINT.UpdateRecord,
        payload,
    );
    return response.data;
};

/**
 * Re-index a sequence by id.
 */
export const updateSequnceIndex = async (
    id: number,
): Promise<Record<string, unknown>> => {
    const url = ENDPOINT.updateSequenceIndex + String(id);
    const response = await apiClient.post<Record<string, unknown>>(url);
    return response.data;
};

/**
 * Record a sequence of user interactions.
 * Adds usersessionid automatically from the current user where available.
 */
export const recordSequence = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<SequenceList> => {
    if (!request) throw new Error('Request object is required');
    const usersessionid = await getUserId();
    if (!usersessionid)
        throw new Error('User session ID could not be retrieved');
    const payload = { ...request, usersessionid };
    const response = await apiClient.post<SequenceList>(
        ENDPOINT.RecordSequence,
        payload,
    );
    return response.data;
};

/**
 * Record a user click event (framework-agnostic).
 * Note: callers should provide clickedname in the request when needed.
 */
export const userClick = async (
    request: ClickTrackRequest,
): Promise<unknown> => {
    if (!request) throw new Error('Request object is required');
    const usersessionid = await getUserId();
    const payload = { ...request, usersessionid };
    const response = await apiClient.put<unknown>(ENDPOINT.UserClick, payload);
    return response.data;
};

/**
 * Delete a recording sequence.
 */
export const deleteRecording = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<SequenceList> => {
    if (!request) throw new Error('Request object is required');
    const usersessionid = await getUserId();
    const payload = { ...request, usersessionid };
    const response = await apiClient.post<SequenceList>(
        ENDPOINT.DeleteSequence,
        payload,
    );
    return response.data;
};

/**
 * Update an existing recording sequence.
 */
export const updateRecording = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<SequenceList> => {
    if (!request) throw new Error('Request object is required');
    const usersessionid = await getUserId();
    const payload = { ...request, usersessionid };
    const response = await apiClient.post<SequenceList>(
        ENDPOINT.updateRecordSequence,
        payload,
    );
    return response.data;
};

/**
 * Fetch status options (category-based).
 */
const statusesCache: Record<string, Promise<StatusRecord[]> | undefined> = {};

export const fetchStatuses = async (
    request: FetchStatusesRequest = { category: 'sequenceList' },
): Promise<StatusRecord[]> => {
    if (!request?.category) throw new Error('Category is required');
    const category = request.category;

    const cachedStatuses = statusesCache[category];
    if (cachedStatuses) {
        return cachedStatuses;
    }

    const fetchPromise = (async () => {
        try {
            const url = processUrlArgs(ENDPOINT.statuses, { category });
            const response = await apiClient.get<StatusRecord[]>(url);
            return response.data;
        } catch (error) {
            delete statusesCache[category];
            throw error;
        }
    })();

    statusesCache[category] = fetchPromise;
    return fetchPromise;
};

/**
 * Profanity check helper (passes text to configured endpoint).
 * Consumers must provide any required headers at gateway; here we only POST the body.
 * If profanity key gating is required, it should be handled by the backend or caller.
 */
export const profanityCheck = async (
    request: string | Record<string, unknown>,
): Promise<ProfanityCheckResponse> => {
    if (!request) throw new Error('Request object is required');

    const headers: Record<string, string> = {
        'Content-Type': 'text/plain',
    };

    // If subscription key is available in config, append it as Ocp-Apim-Subscription-Key
    if (CONFIG.profanity?.config?.key1) {
        headers['Ocp-Apim-Subscription-Key'] = CONFIG.profanity.config.key1;
    }

    const response = await apiClient.post<ProfanityCheckResponse>(
        ENDPOINT.ProfanityCheck,
        request,
        {
            headers: headers,
        },
    );
    return response.data;
};

/**
 * Prepare record sequence payload by pulling recorded nodes from storage.
 * Accepts optional overrides via request: { domain?, userclicknodesSet? }
 */
export const prepareRecordSequencePayload = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<T & SequenceList> => {
    if (!request) throw new Error('Request object is required');

    // Prefer provided userclicknodesSet, else read from storage
    const userclicknodesSet =
        request.userclicknodesSet ??
        ((await StorageUtil.get(CONFIG.RECORDING_SEQUENCE)) as
            | StepRecordInput[]
            | null) ??
        [];
    const ids: string[] = (userclicknodesSet || [])
        .map((item) => String(item.id))
        .filter(Boolean);

    // Determine domain: prefer explicit request.domain, else fetchDomain() result
    let domain = request.domain;
    if (!domain) {
        domain = fetchDomain() || '';
    }

    return {
        ...request,
        domain: domain || '',
        isIgnored: 0,
        isValid: 1,
        userclicknodelist: ids.join(','),
        userclicknodesSet: userclicknodesSet as UserClickNode[],
    } as T & SequenceList;
};

/**
 * Posts a recorded sequence of user interactions to the backend.
 * @param request - An object containing the data required to record the sequence of user interactions.
 * @returns A promise that resolves when the sequence of user interactions has been posted.
 * @throws Error - If no request object is provided.
 */
export const postRecordSequenceData = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<SequenceList> => {
    if (!request) throw new Error('Request object is required');
    const payload = await prepareRecordSequencePayload(request);
    return recordSequence(payload);
};

/**
 * Updates a previously recorded sequence of user interactions.
 * @param request - An object containing the data required to update the sequence of user interactions.
 * @returns A promise that resolves when the sequence of user interactions has been updated.
 * @throws Error - If no request object is provided.
 */
export const updateRecordSequenceData = async <
    T extends SequencePayloadInput = SequenceList,
>(
    request: T,
): Promise<SequenceList> => {
    if (!request) throw new Error('Request object is required');
    const payload = await prepareRecordSequencePayload(request);
    // UI previously called recordSequence for updates as well
    return recordSequence(payload);
};

export type RecordService = {
    recordClicks: typeof recordClicks;
    updateRecordClicks: typeof updateRecordClicks;
    updateSequnceIndex: typeof updateSequnceIndex;
    recordSequence: typeof recordSequence;
    postRecordSequenceData: typeof postRecordSequenceData;
    updateRecordSequenceData: typeof updateRecordSequenceData;
    userClick: typeof userClick;
    deleteRecording: typeof deleteRecording;
    updateRecording: typeof updateRecording;
    fetchStatuses: typeof fetchStatuses;
    profanityCheck: typeof profanityCheck;
    prepareRecordSequencePayload: typeof prepareRecordSequencePayload;
    startRecording: typeof startRecording;
    cancelRecording: typeof cancelRecording;
    finalSaveSequence: typeof finalSaveSequence;
};

/**
 * Orchestrates the final save of a sequence.
 *
 * This includes saving any "dirty" clicks (those without an id) first,
 * then updating the sequence payload and posting it.
 *
 * @param request - The sequence metadata (name, domain, labels, permissions, etc.)
 * @param recordData - The array of recorded click nodes (potentially unsaved)
 * @param onProgress - Optional callback for progress updates (percent: 0-100)
 * @returns Object containing the sequence response and updated recordData
 */
export const finalSaveSequence = async <
    TStep extends StepRecordInput = UserClickNode,
>(
    request: SequenceList,
    recordData: TStep[],
    onProgress?: (percent: number) => void,
): Promise<FinalSaveSequenceResult<TStep>> => {
    if (!request) throw new Error('Request object is required');
    const totalSteps = recordData.length + 1; // +1 for the final sequence record
    let savedSteps = 0;

    const updateProgress = () => {
        if (onProgress) {
            onProgress(Math.ceil((savedSteps / totalSteps) * 100));
        }
    };

    // 1. Save all unsaved clicks sequentially
    const updatedRecordData = [...recordData];
    for (let i = 0; i < updatedRecordData.length; i++) {
        const clickData = updatedRecordData[i];
        if (clickData?.id) {
            savedSteps++;
            updateProgress();
            continue;
        }

        try {
            const resp = await recordClicks(clickData);
            if (resp?.id) {
                updatedRecordData[i] = resp as unknown as TStep;
                savedSteps++;
                updateProgress();
            } else {
                throw new Error(`Failed to record click at index ${i}`);
            }
        } catch (error) {
            console.error('SDK: Error saving individual click', error);
            throw error;
        }
    }

    // 2. Update storage with fully saved click data so it persists
    await StorageUtil.add(updatedRecordData, CONFIG.RECORDING_SEQUENCE, false);

    // 3. Prepare the sequence payload using the updated nodes
    const payload = await prepareRecordSequencePayload({
        ...request,
        userclicknodesSet: updatedRecordData,
    });

    // 4. Final sequence save
    try {
        const response = await recordSequence(payload);
        savedSteps++;
        updateProgress();
        return { response, updatedRecordData };
    } catch (error) {
        console.error('SDK: Error saving final sequence', error);
        throw error;
    }
};

export { startRecording, cancelRecording };
