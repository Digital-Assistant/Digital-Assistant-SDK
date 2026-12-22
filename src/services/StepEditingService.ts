/**
 * StepEditingService
 * Framework-agnostic business logic for editing recording steps
 * Contains all metadata manipulation and step saving logic
 */

import {
    profanityCheck,
    updateRecordClicks,
    updateSequnceIndex,
} from './RecordService';
import type { RecordedElementSelection } from '../models/RecordedObjectData';
import type {
    ProfanityTerm,
    StepRecordInput,
    UserClickNode,
} from '../models/RecordingModels';
import { getObjData } from '../util/node/getObjData';
import { stripPersonalLocatorFields } from '../util/node/nodeLocator';
import {
    validateDelayTime,
    validateStepName,
    validateTooltip,
} from '../util/validation/formValidators';

/**
 * TypeScript Interfaces
 */
export interface UpdateMetadataParams<
    TStep extends StepRecordInput = UserClickNode,
> {
    recordData: TStep[];
    index: number;
    metaKey: string;
    value: unknown;
}

export interface SaveStepParams<TStep extends StepRecordInput = UserClickNode> {
    recordData: TStep[];
    index: number;
    stepEditValue: string;
    isUpdateMode: boolean;
    recordingId?: number;
    slowPlaybackTime?: number;
    skipDuringPlay?: boolean;
    isPersonal?: boolean;
    tooltipInfo?: string;
}

export interface ServiceResult<T = any> {
    success: boolean;
    data?: T;
    error?: string;
}

/**
 * Validate step name and check for profanity
 *
 * @param value - The step name to validate
 * @param enableProfanityCheck - Whether profanity checking is enabled
 * @returns Promise<ServiceResult> with validation result
 */
export const validateStepNameWithProfanity = async (
    value: string,
    enableProfanityCheck: boolean = false,
): Promise<ServiceResult<{ hasProfanity: boolean; cleanedValue: string }>> => {
    // First, basic validation
    const validation = validateStepName(value);
    if (!validation.isValid) {
        return {
            success: false,
            error: validation.error,
        };
    }

    let cleanedValue = value;

    // Check for profanity only if explicitly enabled by the caller (UI is the source of truth)
    if (value.trim() && enableProfanityCheck) {
        try {
            const response = await profanityCheck(value);
            if (response?.Terms && response.Terms.length > 0) {
                // Clean the value by removing profanity terms
                response.Terms.forEach((term: ProfanityTerm) => {
                    // Escape special characters in terms to avoid regex issues
                    const escapedTerm = term.Term.replace(
                        /[.*+?^${}()|[\]\\]/g,
                        '\\$&',
                    );
                    const regex = new RegExp(escapedTerm, 'gi');
                    cleanedValue = cleanedValue.replace(regex, '');
                });
                cleanedValue = cleanedValue.trim();

                return {
                    success: true, // Return true as we've processed and cleaned the input
                    data: {
                        hasProfanity: true,
                        cleanedValue: cleanedValue,
                    },
                    error: 'Profanity detected and removed',
                };
            }
        } catch (error) {
            console.error('Error checking profanity:', error);
            // Fallback to original value if service fails
        }
    }

    return {
        success: true,
        data: {
            hasProfanity: false,
            cleanedValue: cleanedValue,
        },
    };
};

/**
 * Update step metadata in recordData
 *
 * @param params - UpdateMetadataParams containing recordData, index, metaKey, and value
 * @returns Updated recordData array
 */
export const updateStepMetadata = <
    TStep extends StepRecordInput = UserClickNode,
>(
    params: UpdateMetadataParams<TStep>,
): TStep[] => {
    const { recordData, index, metaKey, value } = params;
    const updatedRecordData = [...recordData];

    try {
        const nodeData = getObjData(updatedRecordData[index]?.objectdata);

        // Initialize meta object if it doesn't exist
        if (!nodeData.meta) {
            nodeData.meta = {};
        }

        // Update the metadata
        nodeData.meta[metaKey] = value;
        if (metaKey === 'isPersonal' && Boolean(value)) {
            stripPersonalLocatorFields(nodeData);
        }

        // Update the objectdata
        updatedRecordData[index] = {
            ...updatedRecordData[index],
            objectdata: JSON.stringify(nodeData),
        };

        return updatedRecordData;
    } catch (error) {
        console.error('Error updating step metadata:', error);
        return recordData; // Return original if error
    }
};

/**
 * Toggle skipDuringPlay metadata
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @returns Updated recordData array
 */
export const toggleSkipDuringPlay = <
    TStep extends StepRecordInput = UserClickNode,
>(
    recordData: TStep[],
    index: number,
): TStep[] => {
    const updatedRecordData = [...recordData];

    try {
        const nodeData = getObjData(updatedRecordData[index]?.objectdata);

        if (!nodeData.meta) {
            nodeData.meta = {};
        }

        nodeData.meta.skipDuringPlay = !nodeData.meta.skipDuringPlay;

        updatedRecordData[index] = {
            ...updatedRecordData[index],
            objectdata: JSON.stringify(nodeData),
        };

        return updatedRecordData;
    } catch (error) {
        console.error('Error toggling skipDuringPlay:', error);
        return recordData;
    }
};

/**
 * Toggle isPersonal metadata
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @returns Updated recordData array
 */
export const togglePersonalInfo = <
    TStep extends StepRecordInput = UserClickNode,
>(
    recordData: TStep[],
    index: number,
): TStep[] => {
    const updatedRecordData = [...recordData];

    try {
        const nodeData = getObjData(updatedRecordData[index]?.objectdata);

        if (!nodeData.meta) {
            nodeData.meta = {};
        }

        nodeData.meta.isPersonal = !nodeData.meta.isPersonal;
        if (nodeData.meta.isPersonal) {
            stripPersonalLocatorFields(nodeData);
        }

        updatedRecordData[index] = {
            ...updatedRecordData[index],
            objectdata: JSON.stringify(nodeData),
        };

        return updatedRecordData;
    } catch (error) {
        console.error('Error toggling personal info:', error);
        return recordData;
    }
};

/**
 * Update tooltip metadata
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @param tooltip - Tooltip text to set
 * @returns ServiceResult with updated recordData
 */
export const updateTooltipMetadata = <
    TStep extends StepRecordInput = UserClickNode,
>(
    recordData: TStep[],
    index: number,
    tooltip: string,
): ServiceResult<TStep[]> => {
    // Validate tooltip
    const validation = validateTooltip(tooltip);
    if (!validation.isValid) {
        return {
            success: false,
            error: validation.error,
        };
    }

    try {
        const updatedRecordData = updateStepMetadata({
            recordData,
            index,
            metaKey: 'tooltipInfo',
            value: tooltip,
        });

        return {
            success: true,
            data: updatedRecordData,
        };
    } catch (error) {
        return {
            success: false,
            error: 'Error updating tooltip',
        };
    }
};

/**
 * Update delay time metadata
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @param time - Delay time in milliseconds
 * @returns ServiceResult with updated recordData
 */
export const updateDelayTimeMetadata = <
    TStep extends StepRecordInput = UserClickNode,
>(
    recordData: TStep[],
    index: number,
    time: number | string,
): ServiceResult<TStep[]> => {
    // Validate delay time
    const validation = validateDelayTime(time);
    if (!validation.isValid) {
        return {
            success: false,
            error: validation.error,
        };
    }

    try {
        const numValue = typeof time === 'string' ? parseFloat(time) : time;

        const updatedRecordData = updateStepMetadata({
            recordData,
            index,
            metaKey: 'slowPlaybackTime',
            value: numValue,
        });

        return {
            success: true,
            data: updatedRecordData,
        };
    } catch (error) {
        return {
            success: false,
            error: 'Error updating delay time',
        };
    }
};

/**
 * Update custom metadata (for AI features)
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @param metaKey - The metadata key to update (e.g., 'inputType', 'inputTypeDescription')
 * @param value - The metadata value
 * @returns Updated recordData array
 */
export const updateCustomMetadata = <
    TStep extends StepRecordInput = UserClickNode,
>(
    recordData: TStep[],
    index: number,
    metaKey: string,
    value: unknown,
): TStep[] => {
    return updateStepMetadata({
        recordData,
        index,
        metaKey,
        value,
    });
};

/**
 * Update step type (Link/Highlight)
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @param type - The type to set ('Link' or 'Highlight' or full element object string)
 * @returns Updated recordData array
 */
export const updateStepType = <TStep extends StepRecordInput = UserClickNode>(
    recordData: TStep[],
    index: number,
    type: string,
): TStep[] => {
    const updatedRecordData = [...recordData];
    try {
        const nodeData = getObjData(updatedRecordData[index]?.objectdata);
        if (!nodeData.meta) nodeData.meta = {};

        // Check if type is a JSON string (for full element selection)
        if (type.startsWith('{') && type.endsWith('}')) {
            try {
                const selectedElement = JSON.parse(
                    type,
                ) as RecordedElementSelection;
                if (selectedElement.inputElement !== '') {
                    nodeData.meta.selectedElement = selectedElement;
                }
            } catch (e) {
                console.error('Error parsing selected element JSON:', e);
            }
        } else if (type === 'Highlight') {
            if (!nodeData.meta.selectedElement)
                nodeData.meta.selectedElement = {};
            nodeData.meta.selectedElement.systemTag = 'highlight';
        } else if (type === 'Link') {
            if (nodeData.meta.selectedElement) {
                delete nodeData.meta.selectedElement.systemTag;
                if (Object.keys(nodeData.meta.selectedElement).length === 0) {
                    delete nodeData.meta.selectedElement;
                }
            }
        }

        updatedRecordData[index] = {
            ...updatedRecordData[index],
            objectdata: JSON.stringify(nodeData),
        };
        return updatedRecordData;
    } catch (error) {
        console.error('Error updating step type:', error);
        return recordData;
    }
};

/**
 * Save step changes
 * Handles both recording mode and update mode
 *
 * @param params - SaveStepParams containing all necessary data
 * @returns Promise<ServiceResult> with operation result
 */
export const saveStepChanges = async <
    TStep extends StepRecordInput = UserClickNode,
>(
    params: SaveStepParams<TStep>,
): Promise<ServiceResult<TStep[]>> => {
    const {
        recordData,
        index,
        stepEditValue,
        isUpdateMode,
        recordingId,
        slowPlaybackTime,
        skipDuringPlay,
        isPersonal,
        tooltipInfo,
    } = params;

    try {
        // Create a copy of the current data
        const updatedRecordData = [...recordData];

        // Update the node's objectdata to include the new name
        const nodeData = getObjData(updatedRecordData[index]?.objectdata);
        if (!nodeData.meta) {
            nodeData.meta = {};
        }

        const existingClickedName = updatedRecordData[index]?.clickednodename;
        const existingDisplayText =
            typeof nodeData.meta.displayText === 'string'
                ? nodeData.meta.displayText.trim().toLowerCase()
                : '';
        if (
            (typeof nodeData.meta.originalLabel !== 'string' ||
                nodeData.meta.originalLabel.trim() === '') &&
            typeof existingClickedName === 'string' &&
            existingClickedName.trim() !== '' &&
            existingClickedName.trim().toLowerCase() !== existingDisplayText
        ) {
            nodeData.meta.originalLabel = existingClickedName;
        }

        nodeData.meta.displayText = stepEditValue;

        // Apply additional metadata fields if provided
        if (slowPlaybackTime !== undefined)
            nodeData.meta.slowPlaybackTime = slowPlaybackTime;
        if (skipDuringPlay !== undefined)
            nodeData.meta.skipDuringPlay = skipDuringPlay;
        if (isPersonal !== undefined) nodeData.meta.isPersonal = isPersonal;
        if (tooltipInfo !== undefined) nodeData.meta.tooltipInfo = tooltipInfo;
        if (nodeData.meta.isPersonal) {
            stripPersonalLocatorFields(nodeData);
        }

        // Convert back to string and update the objectdata
        updatedRecordData[index] = {
            ...updatedRecordData[index],
            objectdata: JSON.stringify(nodeData),
            clickednodename: stepEditValue, // Update for backward compatibility
        };

        // If in update mode, update the record in the backend
        if (isUpdateMode && recordingId) {
            try {
                await updateRecordClicks(updatedRecordData[index]);
                await updateSequnceIndex(recordingId);
            } catch (error) {
                console.error('Error updating record in backend:', error);
                return {
                    success: false,
                    error: 'Failed to update record in backend',
                };
            }
        }

        return {
            success: true,
            data: updatedRecordData,
        };
    } catch (error) {
        console.error('Error saving step changes:', error);
        return {
            success: false,
            error: 'Error saving step changes',
        };
    }
};

/**
 * Update step name in record data
 * This is used for real-time updates while editing
 *
 * @param recordData - Array of recording data
 * @param index - Index of the step to update
 * @param stepName - New step name
 * @returns Updated recordData array
 */
export const updateStepName = <TStep extends StepRecordInput = UserClickNode>(
    recordData: TStep[],
    index: number,
    stepName: string,
): TStep[] => {
    return updateStepMetadata({
        recordData,
        index,
        metaKey: 'displayText',
        value: stepName,
    });
};
