/**
 * Client identity headers for requests to the Server.
 */

// Replaced with the package.json version by webpack (DefinePlugin) and by jest.
declare const __UDAN_SDK_VERSION__: string;

const ABSOLUTE_URL = /^([a-z][a-z\d+.-]*:)?\/\//i;

const trimSlashes = (value: string): string => value.replace(/\/+$/, '');

const parseUrl = (value: string): URL | null => {
    try {
        return new URL(value, 'http://relative.invalid');
    } catch {
        return null;
    }
};

/**
 * Whether a request goes to the Server: a relative URL on the Server base, or an
 * absolute URL under it. The identity headers must not reach any other host.
 */
export const isServerRequest = (
    url: string,
    requestBaseUrl: string,
    serverBaseUrl: string,
): boolean => {
    const target =
        ABSOLUTE_URL.test(url) || !requestBaseUrl
            ? url
            : `${trimSlashes(requestBaseUrl)}/${url.replace(/^\/+/, '')}`;
    if (!ABSOLUTE_URL.test(target)) return true;
    if (!serverBaseUrl) return false;

    const targetUrl = parseUrl(target);
    const serverUrl = parseUrl(serverBaseUrl);
    if (!targetUrl || !serverUrl) return false;
    return (
        targetUrl.origin === serverUrl.origin &&
        `${targetUrl.pathname}/`.startsWith(
            `${trimSlashes(serverUrl.pathname)}/`,
        )
    );
};

/**
 * `UDAN-SDK-Version` always; `UDAN-Client` only when the host set `udanClient`.
 */
export const getClientHeaders = (
    udanClient: unknown,
): Record<string, string> => {
    const headers: Record<string, string> = {
        'UDAN-SDK-Version': __UDAN_SDK_VERSION__,
    };
    if (typeof udanClient === 'string' && udanClient.trim() !== '') {
        headers['UDAN-Client'] = udanClient.trim();
    }
    return headers;
};
