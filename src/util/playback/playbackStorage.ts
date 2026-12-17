import { CONFIG } from '../../config';
import { StorageUtil } from '../storage';

interface StoredRecording {
    userclicknodesSet?: Array<{ status?: string }>;
}

/**
 * Synchronously reads the currently selected recording details from storage.
 */
export const readSelectedRecordFromStore = (): unknown => {
    return StorageUtil.getFromStore(CONFIG.SELECTED_RECORDING, false);
};

/**
 * Retrieves the currently selected recording details from storage.
 *
 * @returns A promise that resolves to the selected recording object.
 */
export const getSelectedRecordFromStore = async (): Promise<any> => {
    return readSelectedRecordFromStore();
};

/**
 * Updates the status of a specific node in the selected recording to "completed" and saves it back to storage.
 *
 * @param index The index of the node within the `userclicknodesSet` array to update.
 */
export const updateRecordToStore = async (index: any): Promise<void> => {
    const selectedRecordingDetails =
        (await readSelectedRecordFromStore()) as StoredRecording | null;
    if (
        selectedRecordingDetails &&
        selectedRecordingDetails.userclicknodesSet &&
        selectedRecordingDetails.userclicknodesSet[index]
    ) {
        selectedRecordingDetails.userclicknodesSet[index].status = 'completed';
        StorageUtil.setToStore(
            selectedRecordingDetails,
            CONFIG.SELECTED_RECORDING,
            false,
        );
    }
};
