import { getObjData } from '../node';
import { getAbsoluteOffsets } from '../node';
import { CONFIG } from '../../config';
import { getRuntimeConfig } from '../../config/environment';
import { trigger } from '../node';
import { translate } from '../translate';
import { processDistanceOfNodes } from '../node';
import { matchAction } from './matchAction';
import { removeToolTip } from '../notification';
import { searchNodes } from '../node';
import { addNotification } from '../notification';
import { delay } from './delay';
import { nodeConfig } from '../node';
import { isExcludedPlaybackElement } from '../node/isRendered';

const DYNAMIC_STATE_CLASSES = new Set([
    'ng-star-inserted',
    'ng-valid',
    'ng-invalid',
    'ng-dirty',
    'ng-touched',
    'ng-untouched',
    'ng-pristine',
    'active',
    'focus',
    'hover',
    'selected',
    'open',
    'show',
]);

/**
 * Escapes a CSS identifier token using `CSS.escape` when available, or a
 * CSSOM-compatible fallback for environments such as jsdom.
 */
const escapeCssIdentifier = (token: string): string => {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
        return CSS.escape(token);
    }

    const length = token.length;
    let result = '';
    for (let index = 0; index < length; index++) {
        const codeUnit = token.charCodeAt(index);
        if (codeUnit === 0x0000) {
            result += '\uFFFD';
            continue;
        }
        if (
            (codeUnit >= 0x0001 && codeUnit <= 0x001f) ||
            codeUnit === 0x007f ||
            (index === 0 && codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
            (index === 1 &&
                codeUnit >= 0x0030 &&
                codeUnit <= 0x0039 &&
                token.charCodeAt(0) === 0x002d)
        ) {
            result += `\\${codeUnit.toString(16)} `;
            continue;
        }
        if (index === 0 && length === 1 && codeUnit === 0x002d) {
            result += '\\-';
            continue;
        }
        if (
            codeUnit >= 0x0080 ||
            codeUnit === 0x002d ||
            codeUnit === 0x005f ||
            (codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
            (codeUnit >= 0x0041 && codeUnit <= 0x005a) ||
            (codeUnit >= 0x0061 && codeUnit <= 0x007a)
        ) {
            result += token.charAt(index);
            continue;
        }
        result += `\\${token.charAt(index)}`;
    }
    return result;
};

export {
    getSelectedRecordFromStore,
    updateRecordToStore,
} from './playbackStorage';

/**
 * Plays the next clicked node from the sequence detail after a short delay.
 * It first removes any active tooltips and then triggers a 'ContinuePlay' event.
 */
export const playNextNode = () => {
    setTimeout(function () {
        removeToolTip();
        trigger('ContinuePlay', { action: 'ContinuePlay' });
    }, CONFIG.DEBOUNCE_INTERVAL);
};

/**
 * Matches a recorded DOM node with a live DOM element on the page and then invokes the corresponding action.
 * This function handles various matching strategies, including exact offset matches, distance-based matching,
 * and a fallback to an older search logic. It also incorporates delays for slow playback.
 *
 * @param recordedNode The recorded node object containing its data and metadata.
 * @returns A promise that resolves to `true` if a match is found and action is invoked, `false` otherwise.
 */
export const matchNode = async (recordedNode: any) => {
    // If no recorded node data is provided, consider it a successful "match" and proceed.
    if (!recordedNode.node) {
        return true;
    }

    // Parse the object data from the recorded node.
    const originalNode = getObjData(recordedNode?.node?.objectdata);

    // If the recorded node is marked to be skipped during playback, proceed to the next node.
    if (originalNode.meta?.skipDuringPlay) {
        playNextNode();
        return true;
    }

    // If slow replay is enabled and a `slowPlaybackTime` is specified, introduce a delay.
    if (
        getRuntimeConfig().enableSlowReplay &&
        originalNode.meta &&
        originalNode.meta.slowPlaybackTime !== undefined &&
        parseInt(String(originalNode.meta.slowPlaybackTime), 10) > 0
    ) {
        await delay(
            parseInt(String(originalNode.meta.slowPlaybackTime), 10) * 1000,
        );
    }

    let clickObjects:
        | HTMLCollectionOf<Element>
        | NodeListOf<Element>
        | never[] = [];
    let usedClassSelector = false;
    const originalElement = originalNode?.node;

    // Attempt to find elements by escaped AND class selector for common tags (span, div).
    if (
        originalElement?.nodeName &&
        nodeConfig.commonTags.includes(
            originalElement.nodeName.toLowerCase(),
        ) &&
        typeof originalElement?.className === 'string' &&
        originalElement.className.trim() !== ''
    ) {
        const stableClasses = originalElement.className
            .split(/\s+/)
            .map((token) => token.trim())
            .filter(
                (token) =>
                    token.length > 0 && !DYNAMIC_STATE_CLASSES.has(token),
            );

        if (stableClasses.length > 0) {
            const tag = originalElement.nodeName.toLowerCase();
            const escapedClasses = stableClasses.map(escapeCssIdentifier);
            const selector = `${tag}.${escapedClasses.join('.')}`;
            try {
                clickObjects = document.querySelectorAll(selector);
                usedClassSelector = clickObjects.length > 0;
            } catch {
                clickObjects = [];
            }
        }
    }

    // If no elements were found by class, fall back to finding all elements by tag name.
    if (clickObjects.length === 0 && originalElement?.nodeName) {
        clickObjects = document.getElementsByTagName(originalElement.nodeName);
    }

    const resolveCandidates = async (
        elements: HTMLCollectionOf<Element> | NodeListOf<Element> | never[],
    ): Promise<Element | null> => {
        const compareElements: Array<{ nodeName: string; node: Element }> = []; // Stores elements for the old search logic.
        const matchedElements: Element[] = []; // Stores elements that match by node name.
        let match: Element | null = null; // The best matching element found.

        // Iterate through potential live elements to find a match.
        for (let i = 0; i < elements.length; i++) {
            const compareElement = elements[i];
            if (isExcludedPlaybackElement(compareElement)) {
                continue;
            }
            // Only compare elements with the same node name.
            if (
                originalElement?.nodeName &&
                compareElement.nodeName.toLowerCase() ===
                    originalElement.nodeName.toLowerCase()
            ) {
                // If the original recorded element had offset information, try to find an exact match by coordinates.
                if (originalElement.offset) {
                    const _offsets = getAbsoluteOffsets(
                        compareElement as HTMLElement,
                    );
                    if (
                        _offsets.x == originalElement.offset.x &&
                        _offsets.y == originalElement.offset.y
                    ) {
                        match = compareElement; // Exact match found.
                        break; // Exit loop early.
                    }
                }
                // Add to `compareElements` for the old search logic if no exact match is found yet.
                compareElements.push({
                    nodeName: compareElement.nodeName,
                    node: compareElement,
                });
            }
        }

        // If an exact match wasn't found, apply further matching strategies.
        if (match === null) {
            if (matchedElements.length == 1) {
                // If only one element matched by node name, it's the final match.
                match = matchedElements[0];
            } else if (matchedElements.length > 1) {
                // If multiple elements matched by node name, use distance-based processing to find the closest.
                match = processDistanceOfNodes(matchedElements, recordedNode);
            } else if (matchedElements.length === 0) {
                // If no elements matched by node name, fall back to the older, more general search logic.
                match = await searchNodes(recordedNode, compareElements);
            }
        }

        return match;
    };

    let finalMatchElement: any = await resolveCandidates(clickObjects);

    // If an AND class selector returned only non-matching elements (e.g. an app-specific dynamic
    // state class shifted to a sibling), retry with the full tag fallback before failing.
    if (
        finalMatchElement === null &&
        usedClassSelector &&
        originalElement?.nodeName
    ) {
        const tagFallback = document.getElementsByTagName(
            originalElement.nodeName,
        );
        finalMatchElement = await resolveCandidates(tagFallback);
    }

    // If a matching element is found, invoke the action on it.
    if (finalMatchElement !== null) {
        // matchAction(finalMatchElement, recordedNode.node, recordedNode?.additionalParams?.slowPlaybackTime)
        matchAction(
            finalMatchElement,
            recordedNode.node,
            recordedNode?.selectedRecordingDetails,
        );
        return true;
    } else {
        // If no matching element is found, display an error notification to the user.
        addNotification(
            translate('playBackTittle'),
            translate('playBackError'),
            'error',
        );
        return false;
    }
};
