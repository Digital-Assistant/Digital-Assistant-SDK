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
import {
    escapeCssAttrValue,
    escapeCssIdentifier,
} from '../node/escapeCssIdentifier';
import { isExcludedPlaybackElement, isRendered } from '../node/isRendered';
import { contradictsAllRecordedAttributes } from '../node/narrowCandidates';
import {
    computeRowTextHash,
    computeSiblingPosition,
    detectPositionMode,
    isDynamicId,
} from '../node/nodeLocator';
import type { RecordedObjectData } from '../../models/RecordedObjectData';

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

const TEST_ID_ATTR_CANDIDATES = [
    'data-testid',
    'data-test-id',
    'data-qa',
    'data-cy',
    'data-automation-id',
] as const;

const queryUniqueDirectMatch = (selector: string): HTMLElement | null => {
    try {
        const matches = Array.from(document.querySelectorAll(selector)).filter(
            (el): el is HTMLElement =>
                !isExcludedPlaybackElement(el) && isRendered(el),
        );
        return matches.length === 1 ? matches[0] : null;
    } catch {
        return null;
    }
};

type DirectSelectorKind = 'testId' | 'stableId' | 'cssPath';

const resolveDirectLocatorMatch = (
    recordedNode: {
        clickednodename?: string;
        node?: {
            clickedpath?: string;
            clickednodename?: string;
            [key: string]: unknown;
        } | null;
        [key: string]: unknown;
    },
    originalNode: RecordedObjectData,
): HTMLElement | null => {
    const locator = originalNode?.locator;
    const rawClickedPath =
        typeof recordedNode?.node?.clickedpath === 'string'
            ? recordedNode.node.clickedpath.trim()
            : '';
    const cssPath =
        (typeof locator?.cssPath === 'string' ? locator.cssPath.trim() : '') ||
        rawClickedPath;

    if (!locator && !cssPath) {
        return null;
    }

    const expectedTag =
        typeof originalNode?.node?.nodeName === 'string'
            ? originalNode.node.nodeName.trim().toLowerCase()
            : '';
    const isPersonalNode = Boolean(originalNode?.meta?.isPersonal);
    const recordedRowHash = !isPersonalNode
        ? typeof locator?.context?.rowTextHash === 'string'
            ? locator.context.rowTextHash.trim()
            : ''
        : '';
    const recordedSiblingTotal =
        typeof locator?.context?.siblingTotal === 'number'
            ? locator.context.siblingTotal
            : null;
    const recordedPositionMode = locator?.geometry?.positionMode;

    const selectors: Array<{ kind: DirectSelectorKind; selector: string }> = [];
    const testId =
        typeof locator?.semantic?.testId === 'string'
            ? locator.semantic.testId.trim()
            : '';
    if (testId !== '') {
        const testIdAttr =
            typeof locator?.semantic?.testIdAttr === 'string' &&
            TEST_ID_ATTR_CANDIDATES.includes(
                locator.semantic
                    .testIdAttr as (typeof TEST_ID_ATTR_CANDIDATES)[number],
            )
                ? locator.semantic.testIdAttr
                : 'data-testid';
        selectors.push({
            kind: 'testId',
            selector: `[${testIdAttr}="${escapeCssAttrValue(testId)}"]`,
        });
    }

    const stableId =
        !locator?.semantic?.dynamicId &&
        typeof locator?.semantic?.stableId === 'string'
            ? locator.semantic.stableId.trim()
            : '';
    if (stableId !== '' && !isDynamicId(stableId)) {
        selectors.push({
            kind: 'stableId',
            selector: `#${escapeCssIdentifier(stableId)}`,
        });
    }

    if (cssPath !== '') {
        selectors.push({ kind: 'cssPath', selector: cssPath });
    }

    for (const { kind, selector } of selectors) {
        const candidate = queryUniqueDirectMatch(selector);
        if (!candidate) {
            continue;
        }
        if (
            expectedTag !== '' &&
            candidate.nodeName.toLowerCase() !== expectedTag
        ) {
            continue;
        }
        if (
            contradictsAllRecordedAttributes(
                candidate,
                recordedNode,
                originalNode,
                isPersonalNode,
            )
        ) {
            continue;
        }
        if (
            (recordedPositionMode === 'fixed' ||
                recordedPositionMode === 'sticky') &&
            detectPositionMode(candidate) !== recordedPositionMode
        ) {
            continue;
        }
        if (kind === 'cssPath') {
            // Guard positional cssPath against shifted table rows / list items
            if (recordedRowHash !== '') {
                if (computeRowTextHash(candidate) !== recordedRowHash) {
                    continue;
                }
            } else if (selector.includes(':nth-of-type(')) {
                const candidatePos = computeSiblingPosition(candidate);
                if (
                    isPersonalNode &&
                    ((recordedSiblingTotal !== null &&
                        recordedSiblingTotal > 1) ||
                        candidatePos.siblingTotal > 1 ||
                        computeRowTextHash(candidate, {
                            allowGenericContainer: false,
                        }) !== undefined)
                ) {
                    continue;
                }
                if (
                    recordedSiblingTotal !== null &&
                    recordedSiblingTotal > 1 &&
                    candidatePos.siblingTotal !== recordedSiblingTotal
                ) {
                    continue;
                }
            }
        }
        return candidate;
    }

    return null;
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

    // Tier 1: Direct v2 locator resolution (testId -> stableId -> escaped structural cssPath)
    const directMatch = resolveDirectLocatorMatch(recordedNode, originalNode);
    if (directMatch !== null) {
        matchAction(
            directMatch,
            recordedNode.node,
            recordedNode?.selectedRecordingDetails,
        );
        return true;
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
