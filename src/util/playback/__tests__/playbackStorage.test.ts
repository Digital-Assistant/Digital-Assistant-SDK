import {
    getSelectedRecordFromStore,
    readSelectedRecordFromStore,
    updateRecordToStore,
} from '../playbackStorage';
import { CONFIG } from '../../../config';
import { StorageUtil } from '../../storage';

jest.mock('../../storage', () => ({
    StorageUtil: {
        getFromStore: jest.fn(),
        setToStore: jest.fn(),
    },
}));

describe('playbackStorage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('readSelectedRecordFromStore', () => {
        it('should synchronously return the selected recording from storage', () => {
            const mockRecording = { id: 'rec-sync', userclicknodesSet: [] };
            (StorageUtil.getFromStore as jest.Mock).mockReturnValue(
                mockRecording,
            );

            const result = readSelectedRecordFromStore();

            expect(StorageUtil.getFromStore).toHaveBeenCalledWith(
                CONFIG.SELECTED_RECORDING,
                false,
            );
            expect(result).toBe(mockRecording);
            expect(result).not.toBeInstanceOf(Promise);
        });

        it('should return null when no recording is stored', () => {
            (StorageUtil.getFromStore as jest.Mock).mockReturnValue(null);

            expect(readSelectedRecordFromStore()).toBeNull();
        });
    });

    describe('getSelectedRecordFromStore', () => {
        it('should asynchronously resolve to the stored recording', async () => {
            const mockRecording = { id: 'rec-async' };
            (StorageUtil.getFromStore as jest.Mock).mockReturnValue(
                mockRecording,
            );

            const pending = getSelectedRecordFromStore();
            expect(pending).toBeInstanceOf(Promise);
            await expect(pending).resolves.toEqual(mockRecording);
        });
    });

    describe('updateRecordToStore', () => {
        it('should mark the indexed node completed and persist to storage', async () => {
            const mockRecording = {
                userclicknodesSet: [
                    { status: 'pending' },
                    { status: 'pending' },
                ],
            };
            (StorageUtil.getFromStore as jest.Mock).mockReturnValue(
                mockRecording,
            );

            await updateRecordToStore(1);

            expect(StorageUtil.setToStore).toHaveBeenCalledWith(
                {
                    userclicknodesSet: [
                        { status: 'pending' },
                        { status: 'completed' },
                    ],
                },
                CONFIG.SELECTED_RECORDING,
                false,
            );
        });

        it('should do nothing when recording or node index is missing', async () => {
            (StorageUtil.getFromStore as jest.Mock).mockReturnValue(null);
            await updateRecordToStore(0);
            expect(StorageUtil.setToStore).not.toHaveBeenCalled();

            (StorageUtil.getFromStore as jest.Mock).mockReturnValue({
                userclicknodesSet: [{ status: 'pending' }],
            });
            await updateRecordToStore(3);
            expect(StorageUtil.setToStore).not.toHaveBeenCalled();
        });
    });
});
