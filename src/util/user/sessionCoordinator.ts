import { UDASessionData } from '../../models/UDASessionData';
import {
    getBrowserVar,
    getUDABrowserPlugin,
} from '../browser/browserConstants';
import { getTab } from '../screen';
import { UDAConsoleLogger } from '../error';

export interface BrowserTabsSender {
    tabs: {
        sendMessage: (
            tabId: number,
            payload: { action: string; data: string },
        ) => Promise<unknown> | unknown;
    };
}

export interface ActiveTab {
    id: number;
}

export interface SessionTransportDeps {
    getUDABrowserPlugin?: () => boolean;
    getBrowserVar?: () => BrowserTabsSender;
    getTab?: () => Promise<ActiveTab | null | undefined>;
    logInfo?: (message: string, level?: number) => void;
    dispatchEvent?: (event: Event) => boolean;
}

export const createSessionEvent = (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
): CustomEvent | Record<string, never> => {
    switch (sendAction) {
        case 'UDAUserSessionData':
            return new CustomEvent('UDAUserSessionData', {
                detail: { data: JSON.stringify(udaSessionData) },
                bubbles: false,
                cancelable: false,
            });
        case 'UDAAuthenticatedUserSessionData':
            return new CustomEvent('UDAAuthenticatedUserSessionData', {
                detail: { data: JSON.stringify(udaSessionData) },
                bubbles: false,
                cancelable: false,
            });
        case 'UDAAlertMessageData':
            return new CustomEvent('UDAAlertMessageData', {
                detail: { data: message },
                bubbles: false,
                cancelable: false,
            });
        default:
            return {};
    }
};

export const dispatchSessionEvent = (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    dispatchEvent: (event: Event) => boolean = (event) =>
        document.dispatchEvent(event),
): void => {
    const sessionEvent = createSessionEvent(
        udaSessionData,
        sendAction,
        message,
    );
    dispatchEvent(sessionEvent as Event);
};

export const sendSessionMessageToTab = async (
    tabId: number,
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    browserVar: BrowserTabsSender = getBrowserVar(),
): Promise<void> => {
    const data =
        sendAction === 'UDAAlertMessageData'
            ? message
            : JSON.stringify(udaSessionData);
    await browserVar.tabs.sendMessage(tabId, {
        action: sendAction,
        data,
    });
};

export const deliverSessionDataToBackground = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    deps: SessionTransportDeps = {},
): Promise<boolean> => {
    const resolveTab = deps.getTab ?? getTab;
    const resolveBrowserVar = deps.getBrowserVar ?? getBrowserVar;
    const logInfo =
        deps.logInfo ??
        ((msg: string, level?: number) => UDAConsoleLogger.info(msg, level));

    const tab = await resolveTab();
    if (!tab) {
        logInfo('No active tab identified.', 2);
        return false;
    }

    await sendSessionMessageToTab(
        tab.id,
        udaSessionData,
        sendAction,
        message,
        resolveBrowserVar(),
    );
    return true;
};

export const deliverSessionData = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    deps: SessionTransportDeps = {},
): Promise<void> => {
    const isBrowserPlugin = deps.getUDABrowserPlugin ?? getUDABrowserPlugin;
    if (isBrowserPlugin() === true) {
        await deliverSessionDataToBackground(
            udaSessionData,
            sendAction,
            message,
            deps,
        );
    } else {
        dispatchSessionEvent(
            udaSessionData,
            sendAction,
            message,
            deps.dispatchEvent,
        );
    }
};
