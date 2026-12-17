//adding the sessionKey to the authid
import { ENDPOINT } from '../../config/endpoints';
import { StorageUtil } from '../storage';
import { getUDASessionName } from '../browser';
import { UDASessionData } from '../../models/UDASessionData';
import { apiClient } from '../../services/apiClient';
import {
    assertAuthConfig,
    getRuntimeConfig,
    hasClientSecret,
    resolveTokenUrl,
    warnClientSecretDeprecated,
} from '../../config/environment';
import { deliverSessionData } from './sessionCoordinator';

export interface BindAccountDeps {
    post?: (url: string, data?: unknown) => Promise<unknown>;
    storeSession?: (data: unknown, key: string) => Promise<void>;
    getSessionName?: () => string;
    onBound?: (
        sessionData: UDASessionData,
        sendAction: string,
    ) => Promise<void>;
    getRuntimeConfig?: typeof getRuntimeConfig;
    assertAuthConfig?: typeof assertAuthConfig;
    hasClientSecret?: typeof hasClientSecret;
    resolveTokenUrl?: typeof resolveTokenUrl;
    warnClientSecretDeprecated?: typeof warnClientSecretDeprecated;
}

export const bindAccountWithDeps = async (
    userAuthData: { id?: unknown },
    udaSessionData: UDASessionData,
    renewToken: unknown,
    deps: BindAccountDeps = {},
): Promise<void> => {
    void renewToken;
    const readRuntimeConfig = deps.getRuntimeConfig ?? getRuntimeConfig;
    const checkAuthConfig = deps.assertAuthConfig ?? assertAuthConfig;
    const checkClientSecret = deps.hasClientSecret ?? hasClientSecret;
    const getTokenBaseUrl = deps.resolveTokenUrl ?? resolveTokenUrl;
    const warnDeprecatedSecret =
        deps.warnClientSecretDeprecated ?? warnClientSecretDeprecated;
    const post =
        deps.post ??
        ((url: string, data?: unknown) => apiClient.post(url, data));
    const storeSession =
        deps.storeSession ??
        ((data: unknown, key: string) => StorageUtil.add(data, key));
    const resolveSessionName = deps.getSessionName ?? getUDASessionName;
    const onBound = deps.onBound ?? deliverSessionData;

    const globalConfig = readRuntimeConfig();
    checkAuthConfig(globalConfig);
    const payLoad: Record<string, unknown> = {
        uid: udaSessionData.authData.id,
        email: udaSessionData.authData.email,
        realm: globalConfig.realm,
        clientId: globalConfig.clientId,
    };
    if (checkClientSecret(globalConfig)) {
        warnDeprecatedSecret();
        payLoad.clientSecret = globalConfig.clientSecret;
    }
    const authTokenResponse = (await post(
        getTokenBaseUrl(globalConfig) + ENDPOINT.tokenUrl,
        payLoad,
    )) as { data?: { token?: string } } | null | undefined;
    if (authTokenResponse && authTokenResponse?.data?.token) {
        udaSessionData.authData.token = authTokenResponse.data.token;
        const userSessionData: Record<string, unknown> = {
            userauthid: userAuthData.id,
            usersessionid: udaSessionData.sessionKey,
        };
        const response = (await post(
            ENDPOINT.CheckUserSession,
            userSessionData,
        )) as { data?: unknown } | null | undefined;
        if (response && response.data) {
            await storeSession(udaSessionData, resolveSessionName());
            await onBound(udaSessionData, 'UDAAuthenticatedUserSessionData');
        }
    }
};

/**
 * Binds the user account with UDASessionData.
 * @param {Object} userAuthData - User authentication data.
 * @param {Object} UDASessionData - UDA session data.
 * @param {boolean} renewToken - Flag indicating whether to renew the token.
 * @returns {Promise<void>} Promise that resolves when the binding is complete.
 */
export const UDABindAccount = async (
    userAuthData: any,
    UDASessionData: UDASessionData,
    renewToken: any,
) => bindAccountWithDeps(userAuthData, UDASessionData, renewToken);
