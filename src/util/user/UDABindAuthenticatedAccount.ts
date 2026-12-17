//binding session key to the authenticated account
import { UDABindAccount } from './UDABindAccount';
import { ENDPOINT } from '../../config/endpoints';
import { UDASessionData } from '../../models/UDASessionData';
import { apiClient } from '../../services/apiClient';

export interface BindAuthenticatedAccountDeps {
    post?: (url: string, data?: unknown) => Promise<unknown>;
    bindAccount?: (
        userAuthData: unknown,
        sessionData: UDASessionData,
        renewToken: boolean,
    ) => Promise<void>;
}

export const bindAuthenticatedAccountWithDeps = async (
    sessionData: UDASessionData,
    renewToken: boolean = false,
    deps: BindAuthenticatedAccountDeps = {},
): Promise<void> => {
    const post =
        deps.post ??
        ((url: string, data?: unknown) => apiClient.post(url, data));
    const bindAccount = deps.bindAccount ?? UDABindAccount;
    const authData = {
        authid: sessionData.authData.id,
        emailid: sessionData.authData.email,
        authsource: sessionData.authenticationSource,
    };
    const response = await post(ENDPOINT.CheckUserId, authData);
    if (response) {
        if (sessionData.sessionKey !== null) {
            await bindAccount(response, sessionData, renewToken);
        }
    }
};

/**
 * Binds the authenticated account with UDASessionData.
 * @param {any} sessionData - The UDA session data.
 * @param {boolean} [renewToken=false] - Flag indicating whether to renew the token.
 * @returns {Promise<void>} A Promise that resolves when the binding is complete.
 */
export const UDABindAuthenticatedAccount = async (
    sessionData: UDASessionData,
    renewToken: boolean = false,
) => bindAuthenticatedAccountWithDeps(sessionData, renewToken);
