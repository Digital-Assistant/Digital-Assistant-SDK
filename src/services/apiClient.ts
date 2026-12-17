import axios from 'axios';
import { store } from '../store';
import type { RootState } from '../store';
import { specialNodes } from '../util/specialNodes';
import { trigger } from '../util/node/events';
import {
    assertAuthConfig,
    getRuntimeConfig,
    resolveApiBaseUrl,
} from '../config/environment';
import { resolveHostBearer } from './hostAuthToken';
import { getClientHeaders, isServerRequest } from './clientHeaders';
import {
    getRefusal,
    isClientUnsupported,
    noteDeprecation,
    parseProblemDetails,
    recordRefusal,
} from './serverNotices';
import type { ProblemDetails } from './serverNotices';

/**
 * Configuration options for the API client
 */
export interface ApiClientConfig {
    baseURL?: string;
    timeout?: number;
    additionalHeaders?: Record<string, string>;
}

/**
 * Response wrapper for API calls
 */
export interface ApiResponse<T = any> {
    data: T;
    status: number;
    statusText: string;
}

/**
 * Error structure for API errors
 */
export interface ApiError {
    message: string;
    status?: number;
    code?: string;
    data?: unknown;
    /** Set when the error body is Problem Details (RFC 9457). */
    problem?: ProblemDetails;
}

type AxiosClientInstance = ReturnType<typeof axios.create>;
type AxiosRequestOptions = Parameters<AxiosClientInstance['get']>[1] &
    Record<string, unknown>;
type RequestInterceptorFn = NonNullable<
    Parameters<AxiosClientInstance['interceptors']['request']['use']>[0]
>;
type RequestInterceptorConfig = Parameters<RequestInterceptorFn>[0] & {
    udaServer?: string;
};
type ResponseInterceptorResult = Parameters<
    NonNullable<
        Parameters<AxiosClientInstance['interceptors']['response']['use']>[0]
    >
>[0];
interface AxiosErrorLike {
    message: string;
    code?: string;
    config?: { udaServer?: string };
    response?: {
        status: number;
        statusText: string;
        data: unknown;
        headers?: Record<string, string | undefined>;
    };
}

/**
 * Central API Client for Digital Assistant SDK
 *
 * This class provides a centralized HTTP client with automatic JWT authentication
 * for all internal SDK services. It reads the JWT token from the Redux store
 * and attaches it to every outgoing request.
 *
 * Features:
 * - Automatic JWT token attachment from centralized state
 * - Request/Response interceptors for authentication
 * - Error handling for 401 responses
 * - Base URL resolved per request from UDAGlobalConfig (environment, apiBaseUrl)
 * - TypeScript support with proper type definitions
 *
 * Usage:
 * ```typescript
 * import { apiClient } from '@udan/digital-assistant-sdk';
 *
 * // Make authenticated requests
 * const response = await apiClient.get('/api/user/profile');
 * const data = await apiClient.post('/api/data', { payload });
 * ```
 */
export class ApiClient {
    private axiosInstance: AxiosClientInstance;
    private config: ApiClientConfig;

    constructor(config: ApiClientConfig = {}) {
        this.config = {
            timeout: 30000,
            ...config,
        };

        // An explicit baseURL is fixed here; without one the request interceptor
        // resolves the base per request from UDAGlobalConfig (environment, apiBaseUrl).
        this.axiosInstance = axios.create({
            baseURL: this.config.baseURL || undefined,
            timeout: this.config.timeout,
            headers: {
                'Content-Type': 'application/json',
                ...this.config.additionalHeaders,
            },
        });

        this.setupRequestInterceptor();
        this.setupResponseInterceptor();
    }

    /**
     * Setup request interceptor to automatically attach JWT token and realm headers
     * Matches the original getHTTPHeaders functionality from UI services
     */
    private setupRequestInterceptor(): void {
        this.axiosInstance.interceptors.request.use(
            (async (rawConfig: RequestInterceptorConfig) => {
                const config = rawConfig as RequestInterceptorConfig & {
                    headers?: Record<string, string>;
                    baseURL?: string;
                    url?: string;
                };
                // Get current state from Redux store
                const state: RootState = store.getState();
                const userState = state.user;

                // Initialize headers
                config.headers = config.headers || {};

                // Extract JWT token from user state - prioritize Keycloak
                let token: string | null = null;

                // 1. Prioritize Keycloak session data
                if (userState.keycloakSessionData?.token) {
                    token = userState.keycloakSessionData.token;
                }
                // 2. Fall back to userSessionData.authData
                else if (userState.userSessionData?.authData) {
                    try {
                        // Handle case where authData is a stringified JSON
                        const authData =
                            typeof userState.userSessionData.authData ===
                            'string'
                                ? JSON.parse(userState.userSessionData.authData)
                                : userState.userSessionData.authData;

                        token =
                            authData?.authData?.token ||
                            authData?.token ||
                            null;
                    } catch (e) {
                        /* Ignore parsing errors */
                    }
                }
                // 3. Fall back to direct token in userData
                else if (userState.userData?.token) {
                    token = userState.userData.token;
                }

                // A token handed in by the host (setAuthToken) beats every stored token
                const hostToken = await resolveHostBearer();
                if (hostToken) {
                    token = hostToken;
                }

                // Attach Authorization header if token exists
                if (token) {
                    config.headers.Authorization = `Bearer ${token}`;
                }

                if (!this.config.baseURL && !config.baseURL) {
                    config.baseURL = resolveApiBaseUrl();
                }

                // No default realm: every request needs realm and clientId
                // (rejects with UDAConfigurationError) and always names its realm.
                const globalConfig = getRuntimeConfig();
                assertAuthConfig(globalConfig);
                config.headers['UDAN-Realm'] = String(
                    globalConfig.realm,
                ).trim();

                // Only the Server gets the client identity headers, not the
                // third-party hosts that are also called through this client.
                const serverBaseUrl = this.getBaseURL();
                const toServer = isServerRequest(
                    config.url || '',
                    config.baseURL || '',
                    serverBaseUrl,
                );
                // Read by the response interceptor
                config.udaServer = toServer ? serverBaseUrl : undefined;

                if (toServer) {
                    // This Server already refused the SDK: do not ask again.
                    // The response interceptor turns this into the same ApiError.
                    const refusal = getRefusal(serverBaseUrl);
                    if (refusal) {
                        return Promise.reject({ ...refusal, config });
                    }
                    Object.assign(
                        config.headers,
                        getClientHeaders(globalConfig.udanClient),
                    );
                }

                return config;
            }) as unknown as RequestInterceptorFn,
            (error: unknown) => {
                return Promise.reject(error);
            },
        );
    }

    /**
     * Setup response interceptor for error handling
     */
    private setupResponseInterceptor(): void {
        this.axiosInstance.interceptors.response.use(
            (response: ResponseInterceptorResult) => {
                const reqConfig = (
                    response as {
                        config?: { udaServer?: string };
                        headers?: Record<string, string | undefined>;
                    }
                ).config;
                if (reqConfig?.udaServer !== undefined) {
                    noteDeprecation(
                        (
                            response as {
                                headers?: Record<string, string | undefined>;
                            }
                        ).headers,
                    );
                }
                return response;
            },
            (rawError: unknown) => {
                const error = (rawError ?? { message: '' }) as AxiosErrorLike;
                const apiError: ApiError = {
                    message: error.message || 'An unknown error occurred',
                    status: error.response?.status,
                    code: error.code,
                    data: error.response?.data,
                };

                // Handle specific HTTP status codes
                if (error.response) {
                    switch (error.response.status) {
                        case 401:
                            apiError.message =
                                'Unauthorized - Authentication required or token expired';
                            // Dispatch event for token refresh if needed
                            this.handleUnauthorizedError();
                            break;
                        case 403:
                            apiError.message =
                                'Forbidden - Insufficient permissions';
                            break;
                        case 404:
                            apiError.message =
                                'Not Found - The requested resource does not exist';
                            break;
                        case 408:
                            apiError.message =
                                'Request Timeout - The server timed out waiting for the request';
                            break;
                        case 429:
                            apiError.message =
                                'Too Many Requests - Rate limit exceeded';
                            break;
                        case 500:
                            apiError.message =
                                'Internal Server Error - Something went wrong on the server';
                            break;
                        case 502:
                            apiError.message =
                                'Bad Gateway - Invalid response from upstream server';
                            break;
                        case 503:
                            apiError.message =
                                'Service Unavailable - The server is temporarily unavailable';
                            break;
                        case 504:
                            apiError.message =
                                'Gateway Timeout - The upstream server timed out';
                            break;
                        default:
                            apiError.message = `HTTP Error ${error.response.status}: ${error.response.statusText}`;
                    }

                    const problem = parseProblemDetails(error.response.data);
                    if (problem) {
                        apiError.problem = problem;
                    }

                    const serverBaseUrl = error.config?.udaServer;
                    if (serverBaseUrl !== undefined) {
                        noteDeprecation(error.response.headers);
                        if (problem && isClientUnsupported(problem)) {
                            recordRefusal(
                                serverBaseUrl,
                                {
                                    message: error.message,
                                    code: error.code,
                                    response: error.response,
                                },
                                problem,
                            );
                        }
                    }
                }

                return Promise.reject(apiError);
            },
        );
    }

    /**
     * Handle 401 Unauthorized errors
     * This could trigger token refresh or logout depending on SDK configuration
     */
    private handleUnauthorizedError(): void {
        // For now, just log the error
        // In the future, this could dispatch Redux actions for token refresh
        console.warn(
            'API Client: Unauthorized request detected. Token may be expired.',
        );

        // Emit custom event for handling in the main application
        if (typeof window !== 'undefined') {
            trigger('UDAGetNewToken', {
                detail: {
                    data: 'UDAGetNewToken',
                    source: 'api-client',
                    timestamp: Date.now(),
                },
            });
        }
    }

    /**
     * Fix the base URL for the API client. An empty string returns to resolving
     * the base per request from UDAGlobalConfig.
     */
    public updateBaseURL(baseURL: string): void {
        this.axiosInstance.defaults.baseURL = baseURL || undefined;
        this.config.baseURL = baseURL;
    }

    /**
     * The base URL the next request will use.
     */
    public getBaseURL(): string {
        return this.config.baseURL || resolveApiBaseUrl();
    }

    /**
     * Update additional headers
     */
    public updateHeaders(headers: Record<string, string>): void {
        this.axiosInstance.defaults.headers.common = {
            ...this.axiosInstance.defaults.headers.common,
            ...headers,
        };
    }

    /**
     * Generic GET request
     */
    public async get<T = any>(
        url: string,
        config?: AxiosRequestOptions,
    ): Promise<ApiResponse<T>> {
        const response = await this.axiosInstance.get<T>(url, config);
        return {
            data: response.data,
            status: response.status,
            statusText: response.statusText,
        };
    }

    /**
     * Generic POST request
     */
    public async post<T = any>(
        url: string,
        data?: unknown,
        config?: AxiosRequestOptions,
    ): Promise<ApiResponse<T>> {
        const response = await this.axiosInstance.post<T>(url, data, config);
        return {
            data: response.data,
            status: response.status,
            statusText: response.statusText,
        };
    }

    /**
     * Generic PUT request
     */
    public async put<T = any>(
        url: string,
        data?: unknown,
        config?: AxiosRequestOptions,
    ): Promise<ApiResponse<T>> {
        const response = await this.axiosInstance.put<T>(url, data, config);
        return {
            data: response.data,
            status: response.status,
            statusText: response.statusText,
        };
    }

    /**
     * Generic PATCH request
     */
    public async patch<T = any>(
        url: string,
        data?: unknown,
        config?: AxiosRequestOptions,
    ): Promise<ApiResponse<T>> {
        const response = await this.axiosInstance.patch<T>(url, data, config);
        return {
            data: response.data,
            status: response.status,
            statusText: response.statusText,
        };
    }

    /**
     * Generic DELETE request
     */
    public async delete<T = any>(
        url: string,
        config?: AxiosRequestOptions,
    ): Promise<ApiResponse<T>> {
        const response = await this.axiosInstance.delete<T>(url, config);
        return {
            data: response.data,
            status: response.status,
            statusText: response.statusText,
        };
    }

    /**
     * Get the underlying Axios instance for advanced usage
     */
    public getAxiosInstance(): AxiosClientInstance {
        return this.axiosInstance;
    }

    /**
     * Mock method to simulate fetching special nodes
     */
    public async fetchSpecialNodes(): Promise<typeof specialNodes> {
        // Replace this with an actual API call when the endpoint is available
        console.warn(
            'API Client: Using mock fetchSpecialNodes. Implement real API call.',
        );
        return specialNodes;
    }

    /**
     * Get current configuration
     */
    public getConfig(): ApiClientConfig {
        return { ...this.config };
    }
}

// Create and export the default API client instance
export const apiClient = new ApiClient();

// Export the class for custom instances
export default ApiClient;
