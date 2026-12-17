import { CONFIG } from '../../config/constants';
import { getRuntimeConfig } from '../../config/environment';
import { StorageUtil } from '../storage/StorageUtil';
import { addBodyEvents } from './addBodyEvents';

type RecordingWindow = Window & {
    isRecording?: boolean;
    udanSelectedNodes?: unknown[];
};

/**
 * Activates recording mode.
 *
 * - Sets the global `window.isRecording` and `CONFIG.isRecording` flags so
 *   every SDK utility that checks recording state behaves correctly.
 * - Persists the flag to SessionStorage via StorageUtil so it survives
 *   panel re-renders.
 * - Calls `addBodyEvents()` to attach click listeners to all DOM elements,
 *   which is what causes user interactions to be captured.
 */
export const startRecording = async (): Promise<void> => {
    const globalConfig = getRuntimeConfig();
    if (globalConfig && globalConfig.enableRecording === false) {
        return;
    }

    if (typeof window !== 'undefined') {
        const recordingWindow = window as RecordingWindow;
        recordingWindow.isRecording = true;
        if (recordingWindow.udanSelectedNodes === undefined) {
            recordingWindow.udanSelectedNodes = [];
        }
    }
    CONFIG.isRecording = true;

    StorageUtil.setToStore(true, CONFIG.RECORDING_SWITCH_KEY, true);

    await addBodyEvents();
};

/**
 * Cancels / stops recording mode.
 *
 * - Clears global flags.
 * - Removes recorded nodes from storage.
 * - Clears the selected nodes list.
 */
export const cancelRecording = (): void => {
    if (typeof window !== 'undefined') {
        const recordingWindow = window as RecordingWindow;
        recordingWindow.isRecording = false;
        if (recordingWindow.udanSelectedNodes) {
            recordingWindow.udanSelectedNodes = [];
        }
    }
    CONFIG.isRecording = false;

    StorageUtil.setToStore(false, CONFIG.RECORDING_SWITCH_KEY, true);
    StorageUtil.setToStore([], CONFIG.RECORDING_SEQUENCE, false);
    StorageUtil.setToStore('off', CONFIG.RECORDING_MANUAL_PLAY, true);
};
