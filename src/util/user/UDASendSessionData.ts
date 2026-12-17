// sending the request back to the webpage for further processing.
import { UDASessionData } from '../../models/UDASessionData';
import {
    getBrowserVar,
    getUDABrowserPlugin,
} from '../browser/browserConstants';
import { UDABindAuthenticatedAccount } from './UDABindAuthenticatedAccount';
import { getTab } from '../screen';
import { UDAConsoleLogger } from '../error';
import {
    dispatchSessionEvent,
    sendSessionMessageToTab,
    SessionTransportDeps,
} from './sessionCoordinator';

export interface SendSessionDataDeps extends SessionTransportDeps {
    bindAuthenticatedAccount?: (
        sessionData: UDASessionData,
        renewToken?: boolean,
    ) => Promise<void>;
}

export const sendSessionDataToBackgroundWithDeps = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    deps: SendSessionDataDeps = {},
): Promise<boolean> => {
    const resolveTab = deps.getTab ?? getTab;
    const resolveBrowserVar = deps.getBrowserVar ?? getBrowserVar;
    const logInfo =
        deps.logInfo ??
        ((msg: string, level?: number) => UDAConsoleLogger.info(msg, level));
    const bindAuthenticatedAccount =
        deps.bindAuthenticatedAccount ?? UDABindAuthenticatedAccount;

    const tab = await resolveTab();
    if (!tab) {
        logInfo('No active tab identified.', 2);
        return false;
    }
    if (sendAction === 'UDAAlertMessageData') {
        await sendSessionMessageToTab(
            tab.id,
            udaSessionData,
            sendAction,
            message,
            resolveBrowserVar(),
        );
        return true;
    } else {
        // Logic to add the authtoken to the session data
        if (
            !Object.prototype.hasOwnProperty.call(
                udaSessionData.authData,
                'token',
            )
        ) {
            await bindAuthenticatedAccount(udaSessionData, false);
        } else {
            await sendSessionMessageToTab(
                tab.id,
                udaSessionData,
                sendAction,
                message,
                resolveBrowserVar(),
            );
        }
        return true;
    }
};

export const sendSessionDataWithDeps = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
    deps: SendSessionDataDeps = {},
): Promise<void> => {
    const isBrowserPlugin = deps.getUDABrowserPlugin ?? getUDABrowserPlugin;
    if (isBrowserPlugin() === true) {
        await sendSessionDataToBackgroundWithDeps(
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

export const UDASendSessionData = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
) => sendSessionDataWithDeps(udaSessionData, sendAction, message);

export const UDASendSessionDataToBackground = async (
    udaSessionData: UDASessionData,
    sendAction = 'UDAUserSessionData',
    message = '',
) => sendSessionDataToBackgroundWithDeps(udaSessionData, sendAction, message);
