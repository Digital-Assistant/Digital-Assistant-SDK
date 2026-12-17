// This module is responsible for recording user click events on DOM elements.
// It performs various checks to determine if a click should be recorded, processes the node data,
// and then saves the relevant information for later playback.

import { CONFIG } from '../../config';
import { getRuntimeConfig } from '../../config/environment';
import { setRecSequenceData, store } from '../../store';
import { UDAConsoleLogger, UDAErrorLogger } from '../error/';
import { clickableElementExists, trigger } from '../node';
import { checkNodeValues } from '../node/checkNodeValues';
import { getClickedInputLabels } from '../node/getClickedInputLabels';
import { addNotification } from '../notification/addNotification';
import { StorageUtil } from '../storage';
import { translate } from '../translate/translation';
import mapClickedElementToHtmlFormElement from '../recording/mapClickedElementToHtmlFormElement';
import { saveClickData, type SavedClickData } from './saveClickData';

const SPECIAL_DISPLAY_TEXTS: ReadonlyArray<readonly [string, string]> = [
    ['textEditors', 'Text Editor'],
    ['dropDowns', 'Drop Down'],
    ['datePicker', 'Date Selector'],
];

interface RecordingTarget {
    recordingNode: HTMLElement;
    addIsPersonal: boolean;
}

const isClickDebounced = (): boolean =>
    Boolean(
        CONFIG.lastClickedTime &&
        (CONFIG.lastClickedTime === Date.now() ||
            CONFIG.lastClickedTime + 300 >= Date.now()),
    );

const isEligibleClickEvent = (
    node: HTMLElement | null | undefined,
    event: { isTrusted?: boolean },
): node is HTMLElement => {
    if (!node) {
        return false;
    }

    const isRecording =
        StorageUtil.getFromStore(CONFIG.RECORDING_SWITCH_KEY, true) == 'true';
    if (!isRecording) {
        return false;
    }

    if (node.isSameNode(window.clickedNode)) {
        return false;
    }

    if (isClickDebounced()) {
        return false;
    }

    return Boolean(event.isTrusted);
};

const shouldRecordClick = (
    node: HTMLElement | null | undefined,
    event: { isTrusted?: boolean },
): RecordingTarget | null => {
    if (!isEligibleClickEvent(node, event)) {
        return null;
    }

    const closestParent = node.closest<HTMLElement>('[udaIgnoreChildren]');
    const recordingNode = closestParent || node;
    const addIsPersonal = Boolean(closestParent);

    if (recordingNode.isSameNode(window.clickedNode)) {
        return null;
    }

    if (
        recordingNode.hasAttribute('udaIgnoreClick') ||
        checkNodeValues(recordingNode, 'exclude') ||
        clickableElementExists(recordingNode) ||
        clickableElementExists(node)
    ) {
        return null;
    }

    return { recordingNode, addIsPersonal };
};

const buildClickMetadata = (
    node: HTMLElement,
    recordingNode: HTMLElement,
    addIsPersonal: boolean,
): { text: string; meta: Record<string, unknown> } => {
    const meta: Record<string, unknown> = {};
    let text: string = getClickedInputLabels(recordingNode) || '';

    if (addIsPersonal) {
        meta.isPersonal = true;
    }

    if (getRuntimeConfig().enableNodeTypeSelection) {
        const systemDetected = mapClickedElementToHtmlFormElement(node);
        meta.systemDetected = systemDetected;
        if (systemDetected.inputElement !== 'others') {
            meta.selectedElement = systemDetected;
        }
    }

    if (!text || text.length > 100 || !text.trim().length) {
        meta.isPersonal = true;
        text = recordingNode.nodeName;
    }

    if (checkNodeValues(recordingNode, 'iconNodes')) {
        meta.isPersonal = true;
    }

    for (const [checkType, displayText] of SPECIAL_DISPLAY_TEXTS) {
        if (checkNodeValues(recordingNode, checkType)) {
            meta.displayText = displayText;
        }
    }

    return { text, meta };
};

const persistRecordedClick = (
    node: HTMLElement,
    recordingNode: HTMLElement,
    resp: SavedClickData,
): void => {
    if (!window.udanSelectedNodes) {
        window.udanSelectedNodes = [];
    }
    window.udanSelectedNodes.push(recordingNode);
    if (!recordingNode.isSameNode(node)) {
        window.udanSelectedNodes.push(node);
    }

    CONFIG.lastClickedTime = Date.now();

    const activeRecordingData = StorageUtil.getFromStore(
        CONFIG.RECORDING_SEQUENCE,
        false,
    ) as unknown[] | null;
    if (activeRecordingData) {
        activeRecordingData.push(resp);
        StorageUtil.setToStore(
            activeRecordingData,
            CONFIG.RECORDING_SEQUENCE,
            false,
        );
    } else {
        StorageUtil.setToStore([resp], CONFIG.RECORDING_SEQUENCE, false);
    }

    const state = store.getState?.();
    const curr = state?.recording?.recSequenceData || [];
    store.dispatch(setRecSequenceData([...curr, resp]));
    UDAConsoleLogger.info('SDK: Triggering updateRecordedData event', 3);
    trigger('updateRecordedData', {});

    addNotification(
        translate('clickAdded'),
        translate('clickAddedDescription'),
        'success',
    );
};

/**
 * Records a user click event on a given DOM node.
 * This function performs several checks to validate the click, processes the node's data,
 * and stores it as part of a recording sequence.
 *
 * @param node The DOM node that was clicked.
 * @param event The event object associated with the click.
 * @returns A boolean indicating whether the click was processed (`true`) or ignored (`false`).
 */
export const recordUserClick = async (
    node: EventTarget | HTMLElement | null | undefined,
    event:
        | Event
        | { isTrusted?: boolean }
        | Record<string, unknown>
        | null
        | undefined,
) => {
    const htmlNode = node as HTMLElement | null | undefined;
    const target = shouldRecordClick(
        htmlNode,
        (event ?? {}) as { isTrusted?: boolean },
    );
    if (!target) {
        return false;
    }

    const { recordingNode, addIsPersonal } = target;
    window.clickedNode = recordingNode;

    const { text, meta } = buildClickMetadata(
        htmlNode as HTMLElement,
        recordingNode,
        addIsPersonal,
    );

    const resp = await saveClickData(recordingNode, text, meta);

    if (resp) {
        persistRecordedClick(htmlNode as HTMLElement, recordingNode, resp);
    } else {
        addNotification(
            translate('clickAddError'),
            translate('clickAddErrorDescription'),
            'error',
        );
        await UDAErrorLogger.error(
            'Unable to save record click ',
            htmlNode?.outerHTML,
        );
    }

    return true;
};
