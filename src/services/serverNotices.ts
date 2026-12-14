/**
 * What the Server tells a client about itself: Problem Details (RFC 9457) error
 * bodies, the refusal of a retired SDK version and deprecation notices.
 * The state lives for one page load.
 */
import { trigger } from '../util/node/events';

/** DOM event on `document`: the Server refuses this SDK version. */
export const UDA_CLIENT_UNSUPPORTED_EVENT = 'UDAClientUnsupported';
/** DOM event on `document`: the SDK called a deprecated Server path. */
export const UDA_DEPRECATION_NOTICE_EVENT = 'UDADeprecationNotice';

// The problem `type` is a URL; only its end is stable.
const CLIENT_UNSUPPORTED_TYPE = 'client-version-unsupported';

export interface ProblemDetails {
    type?: string;
    title?: string;
    status?: number;
    detail?: string;
    instance?: string;
    minVersion?: string;
    upgradeUrl?: string;
    [extension: string]: unknown;
}

/** `detail` of the `UDAClientUnsupported` event. */
export interface ClientUnsupportedDetail {
    minVersion?: string;
    upgradeUrl?: string;
}

/** `detail` of the `UDADeprecationNotice` event: the header values as received. */
export interface DeprecationNoticeDetail {
    deprecation?: string;
    sunset?: string;
    /** Target of the `Link` header with `rel="deprecation"` or `rel="sunset"`. */
    link?: string;
}

/** The parts of a refusing error that later requests are rejected with. */
export interface Refusal {
    message: string;
    code?: string;
    response: {
        status: number;
        statusText: string;
        data: unknown;
    };
}

const refusals = new Map<string, Refusal>();
let refusalAnnounced = false;
let deprecationAnnounced = false;

/**
 * The body as Problem Details, or undefined when it is not one. Unknown members
 * are kept.
 */
export const parseProblemDetails = (
    body: unknown,
): ProblemDetails | undefined => {
    let value = body;
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value);
        } catch {
            return undefined;
        }
    }
    if (!value || typeof value !== 'object') return undefined;
    return typeof (value as ProblemDetails).type === 'string'
        ? (value as ProblemDetails)
        : undefined;
};

export const isClientUnsupported = (problem?: ProblemDetails): boolean =>
    !!problem?.type?.endsWith(CLIENT_UNSUPPORTED_TYPE);

const optionalString = (value: unknown): string | undefined =>
    typeof value === 'string' && value !== '' ? value : undefined;

/**
 * Remembers that this Server refuses the SDK and emits the event the first time.
 */
export const recordRefusal = (
    serverBaseUrl: string,
    { message, code, response }: Refusal,
    problem: ProblemDetails,
): void => {
    const { status, statusText, data } = response;
    refusals.set(serverBaseUrl, {
        message,
        code,
        response: { status, statusText, data },
    });
    if (refusalAnnounced) return;
    refusalAnnounced = true;

    const detail: ClientUnsupportedDetail = {
        minVersion: optionalString(problem.minVersion),
        upgradeUrl: optionalString(problem.upgradeUrl),
    };
    trigger(UDA_CLIENT_UNSUPPORTED_EVENT, { detail });
};

/** The refusal this Server already gave, if any. */
export const getRefusal = (serverBaseUrl: string): Refusal | undefined =>
    refusals.get(serverBaseUrl);

/** Response headers: `AxiosHeaders`, or a plain object with lower-case names. */
type ResponseHeaders = Record<string, unknown> & {
    get?: (name: string) => unknown;
};

const headerValue = (
    headers: ResponseHeaders | undefined,
    name: string,
): string | undefined =>
    optionalString(
        typeof headers?.get === 'function'
            ? headers.get(name)
            : headers?.[name],
    );

const linkTarget = (header?: string): string | undefined => {
    const targets: Record<string, string> = {};
    const links = /<([^>]*)>([^<]*)/g;
    let link: RegExpExecArray | null;
    while ((link = links.exec(header ?? ''))) {
        const rel = /;\s*rel\s*=\s*"?([^";,]+)/i.exec(link[2])?.[1] ?? '';
        for (const name of rel.trim().toLowerCase().split(/\s+/)) {
            targets[name] = targets[name] ?? link[1];
        }
    }
    return targets.deprecation ?? targets.sunset;
};

/**
 * Warns and emits the event for the first response with `Deprecation` or `Sunset`.
 */
export const noteDeprecation = (headers?: ResponseHeaders): void => {
    if (deprecationAnnounced) return;
    const deprecation = headerValue(headers, 'deprecation');
    const sunset = headerValue(headers, 'sunset');
    if (!deprecation && !sunset) return;
    deprecationAnnounced = true;

    const detail: DeprecationNoticeDetail = {
        deprecation,
        sunset,
        link: linkTarget(headerValue(headers, 'link')),
    };
    const facts = [
        deprecation && `Deprecation: ${deprecation}`,
        sunset && `Sunset: ${sunset}`,
        detail.link && `see ${detail.link}`,
    ].filter(Boolean);
    // Not `console.warn(...)`: production builds drop those calls (drop_console),
    // and hosts must see this one.
    const hostConsole = globalThis.console;
    hostConsole.warn(
        `UDA: the Server marks an API path this SDK uses as deprecated (${facts.join('; ')}). Update @udan/digital-assistant-sdk.`,
    );
    trigger(UDA_DEPRECATION_NOTICE_EVENT, { detail });
};
