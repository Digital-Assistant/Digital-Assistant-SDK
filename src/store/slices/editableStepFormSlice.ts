import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { RecordedObjectData } from '../../models/RecordedObjectData';
import type { UserClickNode } from '../../models/RecordingModels';
import { loadFromStorage } from '../../util/storage/storageHelper';

/**
 * TypeScript Interfaces for EditableStepForm State
 */

export interface FormFields {
    stepEditValue: string;
    tooltip: string;
    slowPlaybackTime: string;
    customMetadata: Record<string, unknown>;
}

export interface FormErrors {
    stepProfanityError: boolean;
    stepInputError: boolean;
    tooltipError: boolean;
    slowPlaybackTimeError: boolean;
}

export interface UIState {
    disableTooltipSubmitBtn: boolean;
    isMounted: boolean;
}

export interface EditingWorkflowState {
    isEditing: boolean;
    originalStepData: UserClickNode | null;
    draftChanges: UserClickNode | null;
    validationRequired: boolean;
    validationCompleted: boolean;
    validationInProgress: boolean;
}

export interface EditableStepFormState {
    formFields: FormFields;
    errors: FormErrors;
    uiState: UIState;
    editingWorkflow: EditingWorkflowState;
    currentEditingIndex: number | null;
    isUpdateMode: boolean;
    recordingId: number | null;
}

/**
 * Initial state
 */
const getInitialState = (): EditableStepFormState => ({
    formFields: {
        stepEditValue: '',
        tooltip: '',
        slowPlaybackTime: '',
        customMetadata: {},
    },
    errors: {
        stepProfanityError: false,
        stepInputError: false,
        tooltipError: false,
        slowPlaybackTimeError: false,
    },
    uiState: {
        disableTooltipSubmitBtn: true,
        isMounted: true,
    },
    editingWorkflow: {
        isEditing: false,
        originalStepData: null,
        draftChanges: null,
        validationRequired: false,
        validationCompleted: false,
        validationInProgress: false,
    },
    currentEditingIndex: null,
    isUpdateMode: false,
    recordingId: null,
});

/**
 * Load state from storage (works in service workers and web)
 */
const loadStateFromStorage = (): EditableStepFormState => {
    return loadFromStorage('editableStepFormState', getInitialState());
};

/**
 * Initialize state - can be from localStorage or fresh
 */
const initialState: EditableStepFormState = loadStateFromStorage();

/**
 * Payload types for actions
 */
interface InitializeFormPayload {
    item: UserClickNode;
    index: number;
    isUpdateMode: boolean;
    recordingId?: number;
}

interface UpdateCustomMetadataPayload {
    key: string;
    value: unknown;
}

interface StartStepEditingPayload {
    index: number;
    stepData: UserClickNode;
    recordingId: number;
}

/**
 * EditableStepForm Slice
 */
export const editableStepFormSlice = createSlice({
    name: 'editableStepForm',
    initialState,
    reducers: {
        /**
         * Initialize form with item data
         */
        initializeFormForStep: (
            state: EditableStepFormState,
            action: PayloadAction<InitializeFormPayload>,
        ) => {
            const { item, index, isUpdateMode, recordingId } = action.payload;

            // Parse objectdata to get initial values
            let objectData: RecordedObjectData = {};
            try {
                objectData = (
                    typeof item?.objectdata === 'string'
                        ? JSON.parse(item.objectdata)
                        : item?.objectdata || {}
                ) as RecordedObjectData;
            } catch (e) {
                console.error('Error parsing objectdata:', e);
            }

            // Get the display text from meta or use clickednodename as fallback
            const displayText =
                objectData?.meta?.displayText || item?.clickednodename || '';

            // Get tooltip info from meta
            const tooltipInfo = objectData?.meta?.tooltipInfo || '';

            // Get slow playback time from meta
            const playbackTime = objectData?.meta?.slowPlaybackTime || '';

            // Initialize state with draft changes separate from persistent data
            const newState: EditableStepFormState = {
                formFields: {
                    stepEditValue: displayText,
                    tooltip: tooltipInfo,
                    slowPlaybackTime: playbackTime.toString(),
                    customMetadata: {},
                },
                errors: {
                    stepProfanityError: false,
                    stepInputError: false,
                    tooltipError: false,
                    slowPlaybackTimeError: false,
                },
                uiState: {
                    disableTooltipSubmitBtn: tooltipInfo === '',
                    isMounted: true,
                },
                editingWorkflow: {
                    isEditing: isUpdateMode, // Only true if in update mode
                    originalStepData: item,
                    draftChanges: item, // Initially same as original
                    validationRequired: false,
                    validationCompleted: false,
                    validationInProgress: false,
                },
                currentEditingIndex: index,
                isUpdateMode,
                recordingId: recordingId || null,
            };

            return newState;
        },

        /**
         * Start editing a step (explicit action for update mode)
         */
        startStepEditing: (
            state: EditableStepFormState,
            action: PayloadAction<StartStepEditingPayload>,
        ) => {
            const { index, stepData, recordingId } = action.payload;

            state.currentEditingIndex = index;
            state.isUpdateMode = true;
            state.recordingId = recordingId;

            state.editingWorkflow = {
                isEditing: true,
                originalStepData: stepData,
                draftChanges: stepData,
                validationRequired: false,
                validationCompleted: false,
                validationInProgress: false,
            };

            // Also initialize form fields from the data
            // This logic is duplicated from initializeFormForStep but necessary to keep fields in sync
            let objectData: RecordedObjectData = {};
            try {
                objectData = (
                    typeof stepData?.objectdata === 'string'
                        ? JSON.parse(stepData.objectdata)
                        : stepData?.objectdata || {}
                ) as RecordedObjectData;
            } catch {
                // ignore
            }

            state.formFields.stepEditValue =
                objectData?.meta?.displayText ||
                stepData?.clickednodename ||
                '';
            state.formFields.tooltip = objectData?.meta?.tooltipInfo || '';
            state.formFields.slowPlaybackTime = (
                objectData?.meta?.slowPlaybackTime || ''
            ).toString();
        },

        /**
         * Update draft changes (temporary storage)
         */
        updateDraftChanges: (
            state: EditableStepFormState,
            action: PayloadAction<UserClickNode | Record<string, unknown>>,
        ) => {
            state.editingWorkflow.draftChanges = action.payload;
            // Changes to draft imply validation is now required
            state.editingWorkflow.validationRequired = true;
            state.editingWorkflow.validationCompleted = false;
        },

        /**
         * Start validation control
         */
        startValidation: (
            state: EditableStepFormState,
            action: PayloadAction<number | void>,
        ) => {
            void action;
            state.editingWorkflow.validationRequired = true;
            state.editingWorkflow.validationInProgress = true;
            state.editingWorkflow.validationCompleted = false;
        },

        /**
         * Mark validation as completed
         */
        markValidationCompleted: (state: EditableStepFormState) => {
            state.editingWorkflow.validationCompleted = true;
            state.editingWorkflow.validationInProgress = false;
            state.editingWorkflow.validationRequired = false;
        },

        /**
         * Cancel editing - revert to original state
         */
        cancelStepEditing: (state: EditableStepFormState) => {
            state.isUpdateMode = false;
            state.editingWorkflow = {
                isEditing: false,
                originalStepData: null,
                draftChanges: null,
                validationRequired: false,
                validationCompleted: false,
                validationInProgress: false,
            };
            state.currentEditingIndex = null;
        },

        /**
         * Reset form to initial state
         */
        resetForm: (state: EditableStepFormState) => {
            void state;
            return getInitialState();
        },

        /**
         * Update step name
         */
        updateStepName: (
            state: EditableStepFormState,
            action: PayloadAction<string>,
        ) => {
            state.formFields.stepEditValue = action.payload;
            // Updating field marks validation as required
            if (state.isUpdateMode) {
                state.editingWorkflow.validationRequired = true;
                state.editingWorkflow.validationCompleted = false;

                // Also update draft changes if they exist
                if (state.editingWorkflow.draftChanges) {
                    try {
                        // If existing objectdata is string, parse it
                        const currentObj =
                            state.editingWorkflow.draftChanges.objectdata;
                        const objectData = (
                            typeof currentObj === 'string'
                                ? JSON.parse(currentObj)
                                : currentObj || {}
                        ) as RecordedObjectData;

                        // Update meta display text
                        if (!objectData.meta) objectData.meta = {};
                        objectData.meta.displayText = action.payload;

                        // Update drafted objectdata
                        state.editingWorkflow.draftChanges.objectdata =
                            JSON.stringify(objectData);
                        // Also update clickednodename as fallback
                        state.editingWorkflow.draftChanges.clickednodename =
                            action.payload;
                    } catch (e) {
                        console.error('Error updating draft step name', e);
                    }
                }
            }
        },

        /**
         * Update tooltip
         */
        updateTooltip: (
            state: EditableStepFormState,
            action: PayloadAction<string>,
        ) => {
            state.formFields.tooltip = action.payload;
        },

        /**
         * Update slow playback time
         */
        updateSlowPlaybackTime: (
            state: EditableStepFormState,
            action: PayloadAction<string>,
        ) => {
            state.formFields.slowPlaybackTime = action.payload;
        },

        /**
         * Update custom metadata
         */
        updateCustomMetadata: (
            state: EditableStepFormState,
            action: PayloadAction<UpdateCustomMetadataPayload>,
        ) => {
            const { key, value } = action.payload;
            state.formFields.customMetadata[key] = value;
        },

        /**
         * Clear custom metadata field
         */
        clearCustomMetadata: (
            state: EditableStepFormState,
            action: PayloadAction<string>,
        ) => {
            delete state.formFields.customMetadata[action.payload];
        },

        /**
         * Set step profanity error
         */
        setStepProfanityError: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.errors.stepProfanityError = action.payload;
        },

        /**
         * Set step input error
         */
        setStepInputError: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.errors.stepInputError = action.payload;
        },

        /**
         * Set tooltip error
         */
        setTooltipError: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.errors.tooltipError = action.payload;
        },

        /**
         * Set slow playback time error
         */
        setSlowPlaybackTimeError: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.errors.slowPlaybackTimeError = action.payload;
        },

        /**
         * Set disable tooltip submit button
         */
        setDisableTooltipSubmit: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.uiState.disableTooltipSubmitBtn = action.payload;
        },

        /**
         * Set mounted state
         */
        setMountedState: (
            state: EditableStepFormState,
            action: PayloadAction<boolean>,
        ) => {
            state.uiState.isMounted = action.payload;
        },

        /**
         * Update all errors at once
         */
        setAllErrors: (
            state: EditableStepFormState,
            action: PayloadAction<Partial<FormErrors>>,
        ) => {
            state.errors = { ...state.errors, ...action.payload };
        },
    },
});

// Export actions
export const {
    initializeFormForStep,
    resetForm,
    startStepEditing,
    updateDraftChanges,
    startValidation,
    markValidationCompleted,
    cancelStepEditing,
    updateStepName,
    updateTooltip,
    updateSlowPlaybackTime,
    updateCustomMetadata,
    clearCustomMetadata,
    setStepProfanityError,
    setStepInputError,
    setTooltipError,
    setSlowPlaybackTimeError,
    setDisableTooltipSubmit,
    setMountedState,
    setAllErrors,
} = editableStepFormSlice.actions;

// Export reducer
export default editableStepFormSlice.reducer;
