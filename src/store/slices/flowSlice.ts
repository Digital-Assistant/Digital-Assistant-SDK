import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { loadFromStorage } from '../../util/storage/storageHelper';
import type { SequenceList } from '../../models/RecordingModels';

// Define the state interface for flow data
export interface FlowState {
    searchKeyword: string;
    searchResults: SequenceList[];
    page: number;
    hasMorePages: boolean;
    reFetchSearch: string;
    showSearch: boolean;
    recordSequenceDetailsVisibility: boolean;
}

// Default state
const defaultState: FlowState = {
    searchKeyword: '',
    searchResults: [],
    page: 0,
    hasMorePages: true,
    reFetchSearch: 'off',
    showSearch: true,
    recordSequenceDetailsVisibility: false,
};

// Function to load state from storage (works in service workers and web)
const loadStateFromStorage = (): FlowState => {
    return loadFromStorage('flowState', defaultState);
};

// Initialize state from localStorage
const initialState: FlowState = loadStateFromStorage();

export const flowSlice = createSlice({
    name: 'flow',
    initialState,
    reducers: {
        setSearchKeyword: (state: FlowState, action: PayloadAction<string>) => {
            state.searchKeyword = action.payload;
        },
        setSearchResults: (
            state: FlowState,
            action: PayloadAction<SequenceList[]>,
        ) => {
            state.searchResults = action.payload;
        },
        appendSearchResults: (
            state: FlowState,
            action: PayloadAction<SequenceList[]>,
        ) => {
            state.searchResults = [...state.searchResults, ...action.payload];
        },
        setPage: (state: FlowState, action: PayloadAction<number>) => {
            state.page = action.payload;
        },
        incrementPage: (state: FlowState) => {
            state.page += 1;
        },
        setHasMorePages: (state: FlowState, action: PayloadAction<boolean>) => {
            state.hasMorePages = action.payload;
        },
        setReFetchSearch: (state: FlowState, action: PayloadAction<string>) => {
            state.reFetchSearch = action.payload;
        },
        setShowSearch: (state: FlowState, action: PayloadAction<boolean>) => {
            state.showSearch = action.payload;
        },
        setRecordSequenceDetailsVisibility: (
            state: FlowState,
            action: PayloadAction<boolean>,
        ) => {
            state.recordSequenceDetailsVisibility = action.payload;
        },
        resetFlowState: (state: FlowState) => {
            void state;
            return {
                searchKeyword: '',
                searchResults: [],
                page: 0,
                hasMorePages: true,
                reFetchSearch: 'off',
                showSearch: true,
                recordSequenceDetailsVisibility: false,
            };
        },
    },
});

export const {
    setSearchKeyword,
    setSearchResults,
    appendSearchResults,
    setPage,
    incrementPage,
    setHasMorePages,
    setReFetchSearch,
    setShowSearch,
    setRecordSequenceDetailsVisibility,
    resetFlowState,
} = flowSlice.actions;

export default flowSlice.reducer;
