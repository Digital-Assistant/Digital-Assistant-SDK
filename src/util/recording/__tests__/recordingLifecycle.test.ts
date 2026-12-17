/**
 * Unit tests for recordingLifecycle module (startRecording / cancelRecording)
 */

import { startRecording, cancelRecording } from '../recordingLifecycle';
import { CONFIG } from '../../../config/constants';
import { StorageUtil } from '../../storage/StorageUtil';
import { addBodyEvents } from '../addBodyEvents';

jest.mock('../../storage/StorageUtil', () => ({
    StorageUtil: {
        setToStore: jest.fn(),
    },
}));

jest.mock('../addBodyEvents', () => ({
    addBodyEvents: jest.fn().mockResolvedValue(undefined),
}));

type RecordingWindow = Window & {
    isRecording?: boolean;
    udanSelectedNodes?: unknown[];
};

describe('recordingLifecycle', () => {
    const originalGlobalConfig = (globalThis as { UDAGlobalConfig?: unknown })
        .UDAGlobalConfig;
    const originalConfigIsRecording = CONFIG.isRecording;

    beforeEach(() => {
        jest.clearAllMocks();
        (globalThis as { UDAGlobalConfig?: unknown }).UDAGlobalConfig = {
            enableRecording: true,
        };
        const win = window as RecordingWindow;
        delete win.isRecording;
        delete win.udanSelectedNodes;
        CONFIG.isRecording = false;
    });

    afterEach(() => {
        (globalThis as { UDAGlobalConfig?: unknown }).UDAGlobalConfig =
            originalGlobalConfig;
        CONFIG.isRecording = originalConfigIsRecording;
    });

    describe('startRecording', () => {
        it('does not activate recording when enableRecording is false', async () => {
            (globalThis as { UDAGlobalConfig?: unknown }).UDAGlobalConfig = {
                enableRecording: false,
            };

            await startRecording();

            const win = window as RecordingWindow;
            expect(win.isRecording).toBeUndefined();
            expect(win.udanSelectedNodes).toBeUndefined();
            expect(CONFIG.isRecording).toBe(false);
            expect(StorageUtil.setToStore).not.toHaveBeenCalled();
            expect(addBodyEvents).not.toHaveBeenCalled();
        });

        it('sets global flags, initializes udanSelectedNodes, persists switch key, and calls addBodyEvents', async () => {
            await startRecording();

            const win = window as RecordingWindow;
            expect(win.isRecording).toBe(true);
            expect(win.udanSelectedNodes).toEqual([]);
            expect(CONFIG.isRecording).toBe(true);
            expect(StorageUtil.setToStore).toHaveBeenCalledWith(
                true,
                CONFIG.RECORDING_SWITCH_KEY,
                true,
            );
            expect(addBodyEvents).toHaveBeenCalledTimes(1);
        });

        it('preserves existing udanSelectedNodes when already defined', async () => {
            const existingNodes = [{ id: 'step-1' }];
            (window as RecordingWindow).udanSelectedNodes = existingNodes;

            await startRecording();

            expect((window as RecordingWindow).udanSelectedNodes).toBe(
                existingNodes,
            );
            expect(addBodyEvents).toHaveBeenCalledTimes(1);
        });

        it('falls back to CustomConfig default when UDAGlobalConfig is unset', async () => {
            delete (globalThis as { UDAGlobalConfig?: unknown })
                .UDAGlobalConfig;

            await startRecording();

            expect((window as RecordingWindow).isRecording).toBe(true);
            expect(CONFIG.isRecording).toBe(true);
            expect(addBodyEvents).toHaveBeenCalledTimes(1);
        });
    });

    describe('cancelRecording', () => {
        it('clears global flags, resets udanSelectedNodes, and clears storage keys', () => {
            const win = window as RecordingWindow;
            win.isRecording = true;
            win.udanSelectedNodes = [{ id: 'step-1' }];
            CONFIG.isRecording = true;

            cancelRecording();

            expect(win.isRecording).toBe(false);
            expect(win.udanSelectedNodes).toEqual([]);
            expect(CONFIG.isRecording).toBe(false);
            expect(StorageUtil.setToStore).toHaveBeenNthCalledWith(
                1,
                false,
                CONFIG.RECORDING_SWITCH_KEY,
                true,
            );
            expect(StorageUtil.setToStore).toHaveBeenNthCalledWith(
                2,
                [],
                CONFIG.RECORDING_SEQUENCE,
                false,
            );
            expect(StorageUtil.setToStore).toHaveBeenNthCalledWith(
                3,
                'off',
                CONFIG.RECORDING_MANUAL_PLAY,
                true,
            );
        });

        it('leaves udanSelectedNodes undefined when it was not previously set', () => {
            const win = window as RecordingWindow;
            delete win.udanSelectedNodes;

            cancelRecording();

            expect(win.isRecording).toBe(false);
            expect(win.udanSelectedNodes).toBeUndefined();
            expect(CONFIG.isRecording).toBe(false);
        });
    });
});
