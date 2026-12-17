import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { loadFromStorage } from '../../util/storage/storageHelper';

/**
 * Define the state interface
 * @deprecated Use `EditableStepFormState` from `./editableStepFormSlice` instead.
 */
export interface EditingStepState {
    recordingId: number | null; // Ensure type matches initial state
    editingStepId: number | null;
    validationRequired: boolean;
    validationCompleted: boolean;
    editingStepOriginalData: any;
}

// Default state
const defaultState: EditingStepState = {
    recordingId: null,
    editingStepId: null,
    validationRequired: false,
    validationCompleted: false,
    editingStepOriginalData: null,
};

// Function to load state from storage (works in service workers and web)
const loadStateFromStorage = (): EditingStepState => {
    return loadFromStorage('editingState', defaultState);
};

// Initialize state from localStorage
const initialState: EditingStepState = loadStateFromStorage();

/**
 * Legacy step-editing slice (not mounted in `store`).
 * @deprecated Use `editableStepFormSlice` instead.
 */
export const editingSlice = createSlice({
    name: 'editing',
    initialState,
    reducers: {
        startEditingStep: (
            state: EditingStepState,
            action: PayloadAction<{
                recordingId: number;
                editingStepId: number;
                editingStepData: any;
            }>,
        ) => {
            state.recordingId = action.payload.recordingId;
            state.editingStepId = action.payload.editingStepId;
            state.editingStepOriginalData = action.payload.editingStepData;
        },
        cancelEditingStep: (state: EditingStepState) => {
            state.recordingId = null;
            state.editingStepId = null;
            state.validationRequired = false;
            state.validationCompleted = false;
            state.editingStepOriginalData = null;
        },
        startValidation: (state: EditingStepState) => {
            state.validationRequired = true;
            state.validationCompleted = false;
        },
        markValidationCompleted: (state: EditingStepState) => {
            state.validationCompleted = true;
        },
        resetValidationState: (state: EditingStepState) => {
            void state;
            return {
                recordingId: null,
                editingStepId: null,
                validationRequired: false,
                validationCompleted: false,
                editingStepOriginalData: null,
            };
        },
    },
});

export const {
    /** @deprecated Use `editableStepFormSlice` instead. */
    startValidation,
    /** @deprecated Use `editableStepFormSlice` instead. */
    markValidationCompleted,
    /** @deprecated Use `editableStepFormSlice` instead. */
    resetValidationState,
    /** @deprecated Use `editableStepFormSlice` instead. */
    startEditingStep,
    /** @deprecated Use `editableStepFormSlice` instead. */
    cancelEditingStep,
} = editingSlice.actions;

/** @deprecated Use `editableStepFormSlice` instead. */
export default editingSlice.reducer;
