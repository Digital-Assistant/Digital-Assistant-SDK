import {
    validateStepNameWithProfanity,
    updateStepMetadata,
    saveStepChanges,
    togglePersonalInfo,
    toggleSkipDuringPlay,
} from '../StepEditingService';
import {
    profanityCheck,
    updateRecordClicks,
    updateSequnceIndex,
} from '../RecordService';
import { validateStepName } from '../../util/validation/formValidators';

jest.mock('../RecordService');
jest.mock('../../util/validation/formValidators');

describe('StepEditingService', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('validateStepNameWithProfanity', () => {
        it('returns success false if basic validation fails', async () => {
            (validateStepName as jest.Mock).mockReturnValue({
                isValid: false,
                error: 'Too short',
            });

            const result = await validateStepNameWithProfanity('a');

            expect(result.success).toBe(false);
            expect(result.error).toBe('Too short');
        });

        it('returns success true and cleaned value if profanity detected', async () => {
            (validateStepName as jest.Mock).mockReturnValue({ isValid: true });
            (profanityCheck as jest.Mock).mockResolvedValue({
                Terms: [{ Term: 'badword' }, { Term: 'nasty' }],
            });

            const result = await validateStepNameWithProfanity(
                'This is a badword and nasty string',
                true,
            );

            expect(result.success).toBe(true);
            expect(result.data?.hasProfanity).toBe(true);
            expect(result.data?.cleanedValue).toBe('This is a  and  string');
            expect(result.error).toBe('Profanity detected and removed');
        });

        it('returns no profanity if response Terms is empty', async () => {
            (validateStepName as jest.Mock).mockReturnValue({ isValid: true });
            (profanityCheck as jest.Mock).mockResolvedValue({ Terms: [] });

            const result = await validateStepNameWithProfanity(
                'Clean string',
                true,
            );

            expect(result.success).toBe(true);
            expect(result.data?.hasProfanity).toBe(false);
            expect(result.data?.cleanedValue).toBe('Clean string');
        });
    });

    describe('updateStepMetadata', () => {
        it('updates metadata correctly in recordData', () => {
            const recordData = [
                { objectdata: JSON.stringify({ meta: { existing: 'val' } }) },
            ];

            const result = updateStepMetadata({
                recordData,
                index: 0,
                metaKey: 'newKey',
                value: 'newVal',
            });

            const updatedObj = JSON.parse(result[0].objectdata);
            expect(updatedObj.meta.existing).toBe('val');
            expect(updatedObj.meta.newKey).toBe('newVal');
        });
    });

    describe('toggleSkipDuringPlay', () => {
        it('toggles skipDuringPlay flag', () => {
            const recordData = [
                {
                    objectdata: JSON.stringify({
                        meta: { skipDuringPlay: false },
                    }),
                },
            ];

            const result = toggleSkipDuringPlay(recordData, 0);
            expect(JSON.parse(result[0].objectdata).meta.skipDuringPlay).toBe(
                true,
            );

            const result2 = toggleSkipDuringPlay(result, 0);
            expect(JSON.parse(result2[0].objectdata).meta.skipDuringPlay).toBe(
                false,
            );
        });
    });

    describe('saveStepChanges', () => {
        it('updates local records and calls backend in update mode', async () => {
            const recordData = [
                {
                    objectdata: JSON.stringify({ meta: {} }),
                    clickednodename: 'old',
                },
            ];

            const params = {
                recordData,
                index: 0,
                stepEditValue: 'new name',
                isUpdateMode: true,
                recordingId: 123,
            };

            (updateRecordClicks as jest.Mock).mockResolvedValue({
                success: true,
            });
            (updateSequnceIndex as jest.Mock).mockResolvedValue({
                success: true,
            });

            const result = await saveStepChanges(params);

            expect(result.success).toBe(true);
            expect(result.data?.[0]?.clickednodename).toBe('new name');
            expect(updateRecordClicks).toHaveBeenCalled();
            expect(updateSequnceIndex).toHaveBeenCalledWith(123);
        });

        it('only updates local records in non-update mode', async () => {
            const recordData = [
                {
                    objectdata: JSON.stringify({ meta: {} }),
                    clickednodename: 'old',
                },
            ];

            const params = {
                recordData,
                index: 0,
                stepEditValue: 'new name',
                isUpdateMode: false,
            };

            const result = await saveStepChanges(params);

            expect(result.success).toBe(true);
            expect(result.data?.[0]?.clickednodename).toBe('new name');
            expect(updateRecordClicks).not.toHaveBeenCalled();
        });

        it('preserves meta.originalLabel on rename and strips locator.context.rowTextHash when marked isPersonal', async () => {
            const recordData = [
                {
                    objectdata: JSON.stringify({
                        meta: { isPersonal: false },
                        locator: {
                            version: 2,
                            context: {
                                rowTextHash: 'sha256:secret',
                                siblingIndex: 0,
                                siblingTotal: 2,
                            },
                        },
                    }),
                    clickednodename: 'Save',
                },
            ];

            const saved = await saveStepChanges({
                recordData,
                index: 0,
                stepEditValue: 'Click Save to submit',
                isUpdateMode: false,
                isPersonal: true,
            });
            expect(saved.success).toBe(true);
            const savedObj = JSON.parse(saved.data?.[0]?.objectdata ?? '{}');
            expect(savedObj.meta.originalLabel).toBe('Save');
            expect(savedObj.meta.displayText).toBe('Click Save to submit');
            expect(savedObj.locator.context.rowTextHash).toBeUndefined();
            expect(savedObj.locator.context.siblingIndex).toBe(0);

            // togglePersonalInfo also strips rowTextHash when toggling isPersonal to true
            const toggled = togglePersonalInfo(recordData, 0);
            const toggledObj = JSON.parse(toggled[0].objectdata);
            expect(toggledObj.meta.isPersonal).toBe(true);
            expect(toggledObj.locator.context.rowTextHash).toBeUndefined();

            // updateStepMetadata strips rowTextHash when setting isPersonal=true
            const updatedMeta = updateStepMetadata({
                recordData,
                index: 0,
                metaKey: 'isPersonal',
                value: true,
            });
            const updatedMetaObj = JSON.parse(updatedMeta[0].objectdata);
            expect(updatedMetaObj.locator.context.rowTextHash).toBeUndefined();

            // Re-editing a legacy step whose clickednodename already equals displayText must not backfill originalLabel
            const legacyEdited = [
                {
                    objectdata: JSON.stringify({
                        meta: { displayText: 'Legacy Custom Name' },
                    }),
                    clickednodename: 'Legacy Custom Name',
                },
            ];
            const reEdited = await saveStepChanges({
                recordData: legacyEdited,
                index: 0,
                stepEditValue: 'Another Custom Name',
                isUpdateMode: false,
            });
            const reEditedObj = JSON.parse(
                reEdited.data?.[0]?.objectdata ?? '{}',
            );
            expect(reEditedObj.meta.originalLabel).toBeUndefined();
            expect(reEditedObj.meta.displayText).toBe('Another Custom Name');
        });
    });
});
