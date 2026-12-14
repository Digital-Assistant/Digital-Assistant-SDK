// Export the API client and related types
export { ApiClient, apiClient } from './apiClient';
export type { ApiClientConfig, ApiResponse, ApiError } from './apiClient';

// Export the names and payloads of the events about the Server
export {
    UDA_CLIENT_UNSUPPORTED_EVENT,
    UDA_DEPRECATION_NOTICE_EVENT,
} from './serverNotices';
export type {
    ProblemDetails,
    ClientUnsupportedDetail,
    DeprecationNoticeDetail,
} from './serverNotices';

// Export the host-provided token API
export {
    setAuthToken,
    clearAuthToken,
    setAuthTokenRenewer,
    getAuthToken,
} from './hostAuthToken';
export type { HostAuthToken, HostAuthTokenRenewer } from './hostAuthToken';

// Export SearchService functions (direct usage)
export { TranslateService } from './TranslateService';
export {
    fetchSearchResults,
    fetchRecord,
    fetchSpecialNodes,
} from './SearchService';
export type { SearchRequest, RecordRequest } from './SearchService';

// Export RecordService functions
export {
    recordClicks,
    updateRecordClicks,
    updateSequnceIndex,
    recordSequence,
    postRecordSequenceData,
    updateRecordSequenceData,
    prepareRecordSequencePayload,
    // userClick as recordUserClick, // alias to avoid clash with trackingService export name
    deleteRecording,
    updateRecording,
    fetchStatuses,
    profanityCheck,
    startRecording,
    cancelRecording,
    finalSaveSequence,
} from './RecordService';

// Export user services
export { getUserId, getSessionKey, getUserSessionId } from './userService';

// Export tracking services
export { recordUserClickData, userClick } from './trackingService';

// Export user vote services
export * from './UserVote';

// Export StepEditingService functions (with aliases to avoid conflicts with Redux actions)
export {
    validateStepNameWithProfanity,
    updateStepMetadata,
    toggleSkipDuringPlay,
    togglePersonalInfo,
    updateTooltipMetadata,
    updateDelayTimeMetadata,
    updateStepType,
    updateCustomMetadata as updateCustomMetadataService, // Aliased to avoid conflict
    saveStepChanges,
    updateStepName as updateStepNameService, // Aliased to avoid conflict
} from './StepEditingService';
export type {
    UpdateMetadataParams,
    SaveStepParams,
    ServiceResult,
} from './StepEditingService';

// Export AuthManager
export * from './AuthManager';
