import { Middleware } from '@reduxjs/toolkit';
import type { RootState } from '../index';
import { StorageUtil } from '../../util/storage';
import { CONFIG } from '../../config';

type PersistedSliceKey =
    | 'recording'
    | 'editableStepForm'
    | 'flow'
    | 'validation';

const PERSISTED_SLICE_STORAGE_KEYS: Record<PersistedSliceKey, string> = {
    recording: CONFIG.RECORDING_SEQUENCE_REDUX,
    editableStepForm: 'editableStepFormState',
    flow: 'flowState',
    validation: 'validationState',
};

// Function to save slice state to storage
const saveSliceStateToStorage = (storageKey: string, sliceState: unknown) => {
    try {
        const payload =
            sliceState && typeof sliceState === 'object'
                ? { ...sliceState }
                : sliceState;
        StorageUtil.setToStore(payload, storageKey, false);
    } catch (err) {
        console.error(`Error saving ${storageKey} state to storage:`, err);
    }
};

const storageMiddleware: Middleware<object, RootState> =
    (storeAPI) => (next) => (action) => {
        const result = next(action); // Let the action go through to the reducers first

        const actionType = action?.type;
        if (
            typeof actionType === 'string' &&
            !actionType.endsWith('/pending') &&
            !actionType.endsWith('/rejected')
        ) {
            const slashIndex = actionType.indexOf('/');
            const sliceName =
                slashIndex > 0 ? actionType.slice(0, slashIndex) : '';
            if (
                sliceName &&
                Object.prototype.hasOwnProperty.call(
                    PERSISTED_SLICE_STORAGE_KEYS,
                    sliceName,
                )
            ) {
                const key = sliceName as PersistedSliceKey;
                const storageKey = PERSISTED_SLICE_STORAGE_KEYS[key];
                const sliceState = storeAPI.getState()[key];
                saveSliceStateToStorage(storageKey, sliceState);
            }
        }

        return result;
    };

export default storageMiddleware;
