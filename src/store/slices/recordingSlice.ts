import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { StorageUtil } from '../../util/storage';
import { CONFIG } from '../../config';
import type { SequenceList, UserClickNode } from '../../models/RecordingModels';

// Define the state interface for recording data
export interface RecordingState {
    isRecording: boolean;
    isPlaying: string;
    manualPlay: string;
    playDelay: string;
    recSequenceData: UserClickNode[];
    selectedRecordingDetails: SequenceList | null;
    showRecord: boolean;
    showLoader: boolean;
}

// Single source of truth for defaults
export const defaultRecordingState: RecordingState = {
    isRecording: false,
    isPlaying: 'off',
    manualPlay: 'off',
    playDelay: 'off',
    recSequenceData: [],
    selectedRecordingDetails: null,
    showRecord: false,
    showLoader: false,
};

// Function to safely coerce an arbitrary object into RecordingState
const coerceRecordingState = (raw: unknown): RecordingState => {
    if (!raw || typeof raw !== 'object') return { ...defaultRecordingState };
    const candidate = raw as Partial<RecordingState>;
    return {
        isRecording:
            typeof candidate.isRecording === 'boolean'
                ? candidate.isRecording
                : defaultRecordingState.isRecording,
        isPlaying:
            typeof candidate.isPlaying === 'string'
                ? candidate.isPlaying
                : defaultRecordingState.isPlaying,
        manualPlay:
            typeof candidate.manualPlay === 'string'
                ? candidate.manualPlay
                : defaultRecordingState.manualPlay,
        playDelay:
            typeof candidate.playDelay === 'string'
                ? candidate.playDelay
                : defaultRecordingState.playDelay,
        recSequenceData: Array.isArray(candidate.recSequenceData)
            ? candidate.recSequenceData
            : [...defaultRecordingState.recSequenceData],
        selectedRecordingDetails:
            candidate.selectedRecordingDetails ??
            defaultRecordingState.selectedRecordingDetails,
        showRecord:
            typeof candidate.showRecord === 'boolean'
                ? candidate.showRecord
                : defaultRecordingState.showRecord,
        showLoader:
            typeof candidate.showLoader === 'boolean'
                ? candidate.showLoader
                : defaultRecordingState.showLoader,
    };
};

// Async thunk to initialize state from storage
export const initializeRecordingState = createAsyncThunk(
    'recording/initialize',
    async () => {
        try {
            const rawState: unknown = await StorageUtil.get(
                CONFIG.RECORDING_SEQUENCE_REDUX,
                true,
            );
            if (rawState === null || typeof rawState === 'undefined') {
                return { ...defaultRecordingState };
            }
            const parsedState =
                typeof rawState === 'string' ? JSON.parse(rawState) : rawState;
            return coerceRecordingState(parsedState);
        } catch (err) {
            console.error('Error loading recording state from storage:', err);
            return { ...defaultRecordingState };
        }
    },
);

const initialState: RecordingState = { ...defaultRecordingState };

export const recordingSlice = createSlice({
    name: 'recording',
    initialState,
    reducers: {
        setIsRecording: (
            state: RecordingState,
            action: PayloadAction<boolean>,
        ) => {
            state.isRecording = action.payload;
        },
        setIsPlaying: (
            state: RecordingState,
            action: PayloadAction<string>,
        ) => {
            state.isPlaying = action.payload;
        },
        setManualPlay: (
            state: RecordingState,
            action: PayloadAction<string>,
        ) => {
            state.manualPlay = action.payload;
        },
        setPlayDelay: (
            state: RecordingState,
            action: PayloadAction<string>,
        ) => {
            state.playDelay = action.payload;
        },
        setRecSequenceData: (
            state: RecordingState,
            action: PayloadAction<UserClickNode[]>,
        ) => {
            state.recSequenceData = action.payload;
        },
        addRecSequenceData: (
            state: RecordingState,
            action: PayloadAction<UserClickNode>,
        ) => {
            state.recSequenceData.push(action.payload);
        },
        setSelectedRecordingDetails: (
            state: RecordingState,
            action: PayloadAction<SequenceList | null>,
        ) => {
            state.selectedRecordingDetails = action.payload;
        },
        setShowRecord: (
            state: RecordingState,
            action: PayloadAction<boolean>,
        ) => {
            state.showRecord = action.payload;
        },
        setShowLoader: (
            state: RecordingState,
            action: PayloadAction<boolean>,
        ) => {
            state.showLoader = action.payload;
        },
        resetRecordingState: () => {
            return { ...defaultRecordingState };
        },
    },
    extraReducers: (builder) => {
        builder.addCase(
            initializeRecordingState.fulfilled,
            (state: RecordingState, action) => {
                return { ...state, ...action.payload };
            },
        );
    },
});

export const {
    setIsRecording,
    setIsPlaying,
    setManualPlay,
    setPlayDelay,
    setRecSequenceData,
    addRecSequenceData,
    setSelectedRecordingDetails,
    setShowRecord,
    setShowLoader,
    resetRecordingState,
} = recordingSlice.actions;

export default recordingSlice.reducer;
