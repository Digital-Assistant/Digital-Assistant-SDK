import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { loadFromStorage } from '../../util/storage/storageHelper';

// Define the state interface
export interface ValidationState {
    recordingId: number | null; // Ensure type matches initial state
    validationRequired: boolean;
    validationCompleted: boolean;
}

// Default state
const defaultState: ValidationState = {
    recordingId: null,
    validationRequired: false,
    validationCompleted: false,
};

// Function to load state from storage (works in service workers and web)
const loadStateFromStorage = (): ValidationState => {
    return loadFromStorage('validationState', defaultState);
};

// Initialize state from localStorage
const initialState: ValidationState = loadStateFromStorage();

export const validationSlice = createSlice({
    name: 'validation',
    initialState,
    reducers: {
        startGlobalValidation: (
            state: ValidationState,
            action: PayloadAction<number>,
        ) => {
            state.recordingId = action.payload;
            state.validationRequired = true;
            state.validationCompleted = false;
        },
        markGlobalValidationCompleted: (state: ValidationState) => {
            state.validationCompleted = true;
        },
        resetValidationState: (state: ValidationState) => {
            void state;
            return {
                recordingId: null,
                validationRequired: false,
                validationCompleted: false,
            };
        },
    },
});

export const {
    startGlobalValidation,
    markGlobalValidationCompleted,
    resetValidationState,
} = validationSlice.actions;
export default validationSlice.reducer;
