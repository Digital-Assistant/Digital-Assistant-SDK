import { apiClient } from './apiClient';
import { ENDPOINT } from '../config/endpoints';
import { specialNodes } from '../util/specialNodes';
import { processUrlArgs } from '../util/urlProcessing';
import { getUserId } from './userService';
import { recordUserClickData } from './trackingService';
import { getRuntimeConfig, resolveLlmUrl } from '../config/environment';
import type { SequenceList } from '../models/RecordingModels';

/**
 * Search request interface
 */
export interface SearchRequest {
    keyword?: string;
    page: number;
    domain?: string;
    additionalParams?: Record<string, unknown> | string | null;
    usersessionid?: string;
    [key: string]: unknown;
}

/**
 * Record fetch request interface
 */
export interface RecordRequest {
    id?: string;
    domain?: string;
    additionalParams?: Record<string, unknown> | string | null;
    usersessionid?: string;
    [key: string]: unknown;
}

let warnedMissingLlmUrl = false;

const warnMissingLlmUrl = (): void => {
    if (warnedMissingLlmUrl) return;
    warnedMissingLlmUrl = true;
    console.warn(
        'UDA: enableAISearch is on but no llmUrl is set; using standard search.',
    );
};

const joinUrl = (base: string, path: string): string =>
    base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');

/**
 * Fetches search results from the backend with error handling
 * @param request - Search request parameters
 * @returns Promise that resolves to the search results
 */
export const fetchSearchResults = async (
    request?: SearchRequest,
): Promise<SequenceList[]> => {
    try {
        // Record user click data if keyword is provided
        if (request?.keyword && request.keyword !== '') {
            await recordUserClickData('search', request.keyword);
        }

        // Set user session ID (matches original implementation)
        const normalizedRequest: SearchRequest = request
            ? { ...request }
            : { page: 1 };
        normalizedRequest.usersessionid = (await getUserId()) || undefined;

        // Clean up null additionalParams
        if (normalizedRequest.additionalParams === null) {
            delete normalizedRequest.additionalParams;
        }

        const globalConfig = getRuntimeConfig();

        // Automatically inject permissions if enabled in global config
        if (normalizedRequest.additionalParams == null) {
            if (globalConfig.enablePermissions && globalConfig.permissions) {
                normalizedRequest.additionalParams = JSON.stringify(
                    globalConfig.permissions,
                );
            }
        }

        // AI search needs an address; without one, use the standard endpoints
        const llmUrl = globalConfig.enableAISearch ? resolveLlmUrl() : '';
        if (globalConfig.enableAISearch && !llmUrl) {
            warnMissingLlmUrl();
        }

        const withPermissions = normalizedRequest.additionalParams != null;
        let endpoint: string;
        if (llmUrl) {
            endpoint = joinUrl(
                llmUrl,
                processUrlArgs(
                    withPermissions
                        ? ENDPOINT.AISearchWithPermissions
                        : ENDPOINT.AISearch,
                    normalizedRequest,
                ),
            );
        } else {
            endpoint = processUrlArgs(
                withPermissions
                    ? ENDPOINT.SearchWithPermissions
                    : ENDPOINT.Search,
                normalizedRequest,
            );
        }

        // Make API request using centralized apiClient
        const response = await apiClient.get<SequenceList[]>(endpoint);

        if (response.data !== undefined) {
            return response.data;
        } else {
            return [];
        }
    } catch (error) {
        const errorMessage =
            error instanceof Error ? error.message : 'Unknown search error';
        console.error('Search service error:', errorMessage);
        throw new Error(`Failed to perform search: ${errorMessage}`);
    }
};

/**
 * Fetch a record from the backend with optional additional parameters and error handling
 * @param request - Record fetch request parameters
 * @returns Promise that resolves to the fetched record
 */
export const fetchRecord = async (
    request?: RecordRequest,
): Promise<SequenceList> => {
    try {
        if (!request) {
            throw new Error('Request parameter is required');
        }

        const normalizedRequest: RecordRequest = { ...request };

        // Clean up null additionalParams
        if (normalizedRequest.additionalParams === null) {
            delete normalizedRequest.additionalParams;
        } else if (normalizedRequest.additionalParams == null) {
            // Automatically inject permissions if enabled in global config
            const globalConfig = getRuntimeConfig();
            if (globalConfig.enablePermissions && globalConfig.permissions) {
                normalizedRequest.additionalParams = JSON.stringify(
                    globalConfig.permissions,
                );
            }
        }

        if (normalizedRequest.additionalParams != null) {
            // Set user session ID when additionalParams is present
            const usersessionid = await getUserId();
            normalizedRequest.usersessionid = usersessionid || undefined;
        }

        // Build the URL
        let url = ENDPOINT.fetchRecord;

        // Determine which endpoint variant to use
        if (normalizedRequest.additionalParams != null) {
            url += '/withPermissions';
        }

        // Append id and domain to the URL
        const recordId = normalizedRequest.id || '';
        const domain = normalizedRequest.domain || '';
        url += '/' + recordId + '?domain=' + domain;

        // Append additional parameters if present
        if (
            normalizedRequest.additionalParams != null &&
            normalizedRequest.usersessionid
        ) {
            const serializedParams =
                typeof normalizedRequest.additionalParams === 'string'
                    ? normalizedRequest.additionalParams
                    : JSON.stringify(normalizedRequest.additionalParams);
            url +=
                '&additionalParams=' +
                encodeURIComponent(serializedParams) +
                '&usersessionid=' +
                encodeURIComponent(normalizedRequest.usersessionid);
        }

        // Make API request using centralized apiClient
        const response = await apiClient.get<SequenceList>(url);
        return response.data;
    } catch (error) {
        const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';
        console.error('Error fetching record:', error);
        throw new Error(`Failed to fetch record: ${errorMessage}`);
    }
};

/**
 * Fetch special nodes processing from backend with error handling
 * @param request - Optional parameters for the special nodes request
 * @returns Promise that resolves to the fetched special nodes
 */
export const fetchSpecialNodes = async (
    request?: Record<string, unknown>,
): Promise<typeof specialNodes> => {
    try {
        // For now, return the static specialNodes configuration
        // In the future, this could make an API call if dynamic special nodes are needed
        processUrlArgs(ENDPOINT.SpecialNodes, request || {});

        // Currently returning static configuration as per original implementation
        return specialNodes;
    } catch (error) {
        const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';
        console.error('Error fetching special nodes:', error);
        throw new Error(`Failed to fetch special nodes: ${errorMessage}`);
    }
};
