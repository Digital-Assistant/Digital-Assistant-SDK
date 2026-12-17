/**
 * OpenAPI-aligned tolerant-reader models for Recording, Search, and Step Editing services.
 * All fields are optional and include `[key: string]: unknown` where responses/payloads
 * may evolve on the Server (`test/contract/openapi.yaml`).
 */

export type StepRecordInput = UserClickNode;

export interface UserClickNode {
    id?: number | string;
    sessionid?: string;
    clickednodename?: string;
    objectdata?: string;
    html5?: number;
    clickedpath?: string;
    urlpath?: string;
    domain?: string;
    createdat?: number;
    [key: string]: unknown;
}

/**
 * OpenAPI `SequenceVotes` schema with tolerant-reader extension support.
 */
export interface SequenceVote {
    id?: number;
    sequenceid?: number;
    upvote?: number;
    downvote?: number;
    [key: string]: unknown;
}

export type SequencePayloadInput = SequenceList;

export interface SequenceList {
    id?: number | string;
    name?: string | null;
    usersessionid?: string | null;
    userclicknodelist?: string;
    domain?: string;
    createdat?: number;
    userclicknodesSet?: UserClickNode[] | null;
    sequenceVotes?: SequenceVote[] | null;
    deleted?: number;
    isValid?: number;
    isIgnored?: number | string;
    additionalParams?: Record<string, unknown> | string | null;
    SharableLink?: string;
    sharableLink?: string;
    upVoteCount?: number;
    downVoteCount?: number;
    [key: string]: unknown;
}

/**
 * OpenAPI `ClickTrack` payload for `PUT /api/clickevents/userclick`.
 */
export interface ClickTrackRequest {
    id?: number;
    usersessionid?: string;
    clicktype?: string;
    clickedname?: string;
    recordid?: number;
    domain?: string;
    createdat?: number;
    [key: string]: unknown;
}

/**
 * OpenAPI `Status` schema with tolerant-reader extension support.
 */
export interface StatusRecord {
    id?: number;
    name?: string;
    description?: string | null;
    category?: string;
    order?: number | null;
    isActive?: boolean;
    createdAt?: string;
    updatedAt?: string;
    [key: string]: unknown;
}

/**
 * Single profanity match returned by `profanityCheck`.
 */
export interface ProfanityTerm {
    Term: string;
    [key: string]: unknown;
}

/**
 * Response returned by the profanity check endpoint.
 */
export interface ProfanityCheckResponse {
    Terms?: ProfanityTerm[];
    [key: string]: unknown;
}

/**
 * Request shape for `fetchStatuses`.
 */
export interface FetchStatusesRequest {
    category: string;
    [key: string]: unknown;
}

/**
 * Return shape for `finalSaveSequence`.
 */
export interface FinalSaveSequenceResult<TStep = UserClickNode> {
    response: SequenceList;
    updatedRecordData: TStep[];
}
