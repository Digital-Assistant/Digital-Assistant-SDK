import { combineReducers, configureStore } from '@reduxjs/toolkit';
import storageMiddleware from '../storageMiddleware';
import {
    editableStepFormReducer,
    flowReducer,
    notificationReducer,
    recordingReducer,
    userReducer,
    validationReducer,
} from '../../slices';
import {
    addRecSequenceData,
    initializeRecordingState,
    resetRecordingState,
    setIsRecording,
} from '../../slices/recordingSlice';
import {
    EditableStepFormState,
    initializeFormForStep,
    resetForm,
    updateStepName,
    updateTooltip,
} from '../../slices/editableStepFormSlice';
import {
    FlowState,
    incrementPage,
    resetFlowState,
    setSearchKeyword,
} from '../../slices/flowSlice';
import {
    ValidationState,
    markGlobalValidationCompleted,
    resetValidationState,
    startGlobalValidation,
} from '../../slices/validationSlice';
import { setUserData } from '../../slices/userSlice';
import { addNotificationAction } from '../../slices/notificationSlice';
import { StorageUtil } from '../../../util/storage';
import { CONFIG } from '../../../config';
import { loadFromStorage } from '../../../util/storage/storageHelper';
import { store as singletonStore } from '../../index';

const createTestStore = () => {
    const rootReducer = combineReducers({
        validation: validationReducer,
        user: userReducer,
        recording: recordingReducer,
        flow: flowReducer,
        editableStepForm: editableStepFormReducer,
        notification: notificationReducer,
    });

    return configureStore({
        reducer: rootReducer,
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware().concat(storageMiddleware),
    });
};

describe('storageMiddleware', () => {
    beforeEach(() => {
        window.localStorage.clear();
        jest.restoreAllMocks();
    });

    it('persists recording slice actions to StorageUtil and hydrates round-trip', async () => {
        const testStore = createTestStore();

        testStore.dispatch(setIsRecording(true));
        testStore.dispatch(addRecSequenceData({ id: 1, action: 'click' }));

        expect(testStore.getState().recording.isRecording).toBe(true);
        const raw = window.localStorage.getItem(
            CONFIG.RECORDING_SEQUENCE_REDUX,
        );
        expect(raw).not.toBeNull();
        expect(JSON.parse(raw as string)).toMatchObject({
            isRecording: true,
            recSequenceData: [{ id: 1, action: 'click' }],
        });

        const freshStore = createTestStore();
        await freshStore.dispatch(initializeRecordingState());
        expect(freshStore.getState().recording.isRecording).toBe(true);
        expect(freshStore.getState().recording.recSequenceData).toEqual([
            { id: 1, action: 'click' },
        ]);

        testStore.dispatch(resetRecordingState());
    });

    it('persists editableStepForm slice actions under editableStepFormState', () => {
        const testStore = createTestStore();

        testStore.dispatch(
            initializeFormForStep({
                item: {
                    objectdata: JSON.stringify({
                        meta: { displayText: 'Step One', tooltipInfo: 'Hint' },
                    }),
                    clickednodename: 'Step One',
                },
                index: 0,
                isUpdateMode: true,
                recordingId: 7,
            }),
        );
        testStore.dispatch(updateStepName('Updated Step'));
        testStore.dispatch(updateTooltip('Updated Tooltip'));

        const persisted = loadFromStorage<EditableStepFormState | null>(
            'editableStepFormState',
            null,
        );
        expect(persisted).not.toBeNull();
        expect(persisted?.formFields.stepEditValue).toBe('Updated Step');
        expect(persisted?.formFields.tooltip).toBe('Updated Tooltip');
        expect(persisted?.recordingId).toBe(7);

        testStore.dispatch(resetForm());
        const resetPersisted = loadFromStorage<EditableStepFormState | null>(
            'editableStepFormState',
            null,
        );
        expect(resetPersisted?.formFields.stepEditValue).toBe('');
    });

    it('persists flow slice actions under flowState', () => {
        const testStore = createTestStore();

        testStore.dispatch(setSearchKeyword('checkout'));
        testStore.dispatch(incrementPage());

        const persisted = loadFromStorage<FlowState | null>('flowState', null);
        expect(persisted).not.toBeNull();
        expect(persisted?.searchKeyword).toBe('checkout');
        expect(persisted?.page).toBe(1);

        testStore.dispatch(resetFlowState());
        expect(
            loadFromStorage<FlowState | null>('flowState', null)?.searchKeyword,
        ).toBe('');
    });

    it('persists validation slice actions under validationState', () => {
        const testStore = createTestStore();

        testStore.dispatch(startGlobalValidation(42));
        testStore.dispatch(markGlobalValidationCompleted());

        const persisted = loadFromStorage<ValidationState | null>(
            'validationState',
            null,
        );
        expect(persisted).toEqual({
            recordingId: 42,
            validationRequired: true,
            validationCompleted: true,
        });

        testStore.dispatch(resetValidationState());
        expect(
            loadFromStorage<ValidationState | null>('validationState', null),
        ).toEqual({
            recordingId: null,
            validationRequired: false,
            validationCompleted: false,
        });
    });

    it('does NOT persist non-persisted slices or actions without a slice prefix', () => {
        const testStore = createTestStore();
        const setToStoreSpy = jest.spyOn(StorageUtil, 'setToStore');

        testStore.dispatch(setUserData({ id: 'user-1' }));
        testStore.dispatch(
            addNotificationAction({
                title: 'Hi',
                description: 'Test',
                status: 'info',
            }),
        );
        testStore.dispatch({ type: 'PLAIN_ACTION' });
        testStore.dispatch({ type: 'recording/initialize/pending' });
        testStore.dispatch({ type: 'recording/initialize/rejected' });

        expect(setToStoreSpy).not.toHaveBeenCalled();
    });

    it('logs error and still updates state when StorageUtil.setToStore throws', () => {
        const testStore = createTestStore();
        const consoleSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => {});
        jest.spyOn(StorageUtil, 'setToStore').mockImplementationOnce(() => {
            throw new Error('storage fail');
        });

        expect(() => testStore.dispatch(setIsRecording(true))).not.toThrow();
        expect(testStore.getState().recording.isRecording).toBe(true);
        expect(consoleSpy).toHaveBeenCalledWith(
            `Error saving ${CONFIG.RECORDING_SEQUENCE_REDUX} state to storage:`,
            expect.any(Error),
        );
        consoleSpy.mockRestore();
    });

    it('wires all 6 mounted slices (and not editing) in the singleton store', () => {
        const state = singletonStore.getState();
        expect(Object.keys(state).sort()).toEqual([
            'editableStepForm',
            'flow',
            'notification',
            'recording',
            'user',
            'validation',
        ]);
        expect('editing' in state).toBe(false);

        singletonStore.dispatch(setSearchKeyword('singleton-check'));
        expect(
            loadFromStorage<FlowState | null>('flowState', null)?.searchKeyword,
        ).toBe('singleton-check');
        singletonStore.dispatch(resetFlowState());
    });
});
