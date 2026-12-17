//getting session key from backend server
import { ENDPOINT } from '../../config/endpoints';
import { UDASessionData } from '../../models/UDASessionData';
import { apiClient } from '../../services/apiClient';

export interface GetSessionKeyDeps {
    get?: (url: string) => Promise<{ data: string | null } | null | undefined>;
}

export const getSessionKeyWithDeps = async (
    udaSessionData: UDASessionData,
    deps: GetSessionKeyDeps = {},
): Promise<UDASessionData> => {
    const get = deps.get ?? ((url: string) => apiClient.get(url));
    const response = await get(ENDPOINT.GetSessionKey);
    if (!response) {
        return response as unknown as UDASessionData;
    }

    udaSessionData.sessionKey = response.data;
    return udaSessionData;
};

export const UDAGetSessionKey = async (UDASessionData: UDASessionData) =>
    getSessionKeyWithDeps(UDASessionData);
