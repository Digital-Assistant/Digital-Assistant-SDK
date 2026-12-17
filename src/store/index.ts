import { combineReducers, configureStore } from '@reduxjs/toolkit';
import storageMiddleware from './middleware/storageMiddleware'; // Import the new middleware

// Import reducers
import {
    validationReducer,
    userReducer,
    recordingReducer,
    flowReducer,
    editableStepFormReducer,
    notificationReducer,
} from './slices';

const rootReducer = combineReducers({
    validation: validationReducer,
    user: userReducer,
    recording: recordingReducer,
    flow: flowReducer,
    editableStepForm: editableStepFormReducer,
    notification: notificationReducer,
});

// Create the store
export const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware().concat(storageMiddleware),
});

// Infer the state type from the combined root reducer
export type RootState = ReturnType<typeof rootReducer>;
export type AppStore = typeof store;

export type AppDispatch = typeof store.dispatch;

// Export actions from all slices
export * from './slices';
