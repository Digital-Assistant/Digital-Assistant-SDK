/**
 * StepEditingWorkflow
 * Orchestrates the workflow for editing steps including:
 * - initializing editing state
 * - managing draft changes
 * - validating changes
 * - saving/committing changes
 */

import type { AppDispatch, RootState } from '../store';
import type { FormFields } from '../store/slices/editableStepFormSlice';
import {
    startStepEditing,
    updateDraftChanges,
    startValidation,
    markValidationCompleted,
    cancelStepEditing,
    setAllErrors,
} from '../store/slices/editableStepFormSlice';
import type { StepRecordInput, UserClickNode } from '../models/RecordingModels';
import {
    validateStepNameWithProfanity,
    saveStepChanges,
    ServiceResult,
    SaveStepParams,
} from './StepEditingService';

export interface WorkflowEditableStepForm {
    formFields: Pick<FormFields, 'stepEditValue'> & Partial<FormFields>;
    currentEditingIndex?: number | null;
    isUpdateMode: boolean;
    recordingId?: number | null;
    editingWorkflow?: { validationCompleted: boolean; [key: string]: unknown };
}

export interface WorkflowStateSnapshot {
    editableStepForm?: WorkflowEditableStepForm;
    core?: { editableStepForm?: WorkflowEditableStepForm };
}

export type WorkflowGetState = () => RootState | WorkflowStateSnapshot;

/**
 * Initiate editing for a specific step
 */
export const initiateStepEditing = <
    TStep extends StepRecordInput = UserClickNode,
>(
    dispatch: AppDispatch,
    index: number,
    stepData: TStep,
    recordingId: number,
): void => {
    dispatch(
        startStepEditing({
            index,
            stepData,
            recordingId,
        }),
    );
};

/**
 * Update step draft data (temporary storage)
 */
export const updateStepDraft = (
    dispatch: AppDispatch,
    changes: Partial<FormFields> | Record<string, unknown>,
): void => {
    dispatch(updateDraftChanges(changes));
};

/**
 * Validate the current step draft
 */
export const validateStepForSave = async (
    dispatch: AppDispatch,
    getState: WorkflowGetState,
): Promise<ServiceResult> => {
    const state = getState() as WorkflowStateSnapshot;
    // Access the slice state - assuming it's available at state.editableStepForm
    const formState: WorkflowEditableStepForm | undefined =
        state.editableStepForm || state.core?.editableStepForm;

    if (!formState) {
        return { success: false, error: 'Form state not found' };
    }

    const { formFields } = formState;

    dispatch(startValidation());

    // Validate step name
    const nameValidation = await validateStepNameWithProfanity(
        formFields.stepEditValue,
        true,
    );

    if (!nameValidation.success) {
        dispatch(setAllErrors({ stepProfanityError: true }));
        return { success: false, error: nameValidation.error };
    }

    // Add more validations as needed (tooltip, playback time, etc.)

    dispatch(markValidationCompleted());

    return { success: true };
};

/**
 * Commit validated changes to the server/persistent storage
 */
export const commitValidatedChanges = async <
    TStep extends StepRecordInput = UserClickNode,
>(
    dispatch: AppDispatch,
    getState: WorkflowGetState,
    recordData: TStep[],
): Promise<ServiceResult<TStep[]>> => {
    void dispatch;
    const state = getState() as WorkflowStateSnapshot;
    const formState: WorkflowEditableStepForm | undefined =
        state.editableStepForm || state.core?.editableStepForm;

    if (!formState) {
        return { success: false, error: 'Form state not found' };
    }

    const {
        formFields,
        currentEditingIndex,
        isUpdateMode,
        recordingId,
        editingWorkflow,
    } = formState;

    if (!editingWorkflow?.validationCompleted) {
        return { success: false, error: 'Validation not completed' };
    }

    if (currentEditingIndex === null || currentEditingIndex === undefined) {
        return { success: false, error: 'No step is being edited' };
    }

    const saveParams: SaveStepParams<TStep> = {
        recordData,
        index: currentEditingIndex,
        stepEditValue: formFields.stepEditValue,
        isUpdateMode,
        recordingId: recordingId || undefined,
    };

    const result = await saveStepChanges(saveParams);

    return result;
};

/**
 * Cancel editing and revert changes
 */
export const cancelAndRevertChanges = (dispatch: AppDispatch): void => {
    dispatch(cancelStepEditing());
};
