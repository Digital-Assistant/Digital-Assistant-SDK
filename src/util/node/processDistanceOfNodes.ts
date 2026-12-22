/**
 * Node Distance Processing Utility Module
 *
 * Delegates multi-candidate spatial disambiguation to `rankByPosition` under Option A
 * (no scrollable `page.height` scaling, no single-axis `x || y` shortcut, and clean
 * `false` return on ambiguous layouts).
 */

import type { RecordedNodeLocator } from '../../models/RecordedObjectData';
import { rankByPosition } from './rankByPosition';
import { UDAConsoleLogger } from '../error/error-log';

/**
 * Processes a collection of matching nodes to find the one spatially closest to a
 * recorded reference node via `rankByPosition`.
 *
 * @param {Array} matchingNodes - An array of candidate DOM nodes to evaluate for proximity.
 * @param {Object} selectedNode - A reference node object containing `nodeInfo`.
 * @param {RecordedNodeLocator | null} recordedLocator - Optional v2 root locator metadata for
 *                                fixed/sticky and container-width-aware ranking.
 *
 * @returns {HTMLElement|false} Returns the winning candidate element, or `false` if
 *                              validation fails or spatial ranking is ambiguous.
 */
export const processDistanceOfNodes = (
    matchingNodes: any,
    selectedNode: any,
    recordedLocator?: RecordedNodeLocator | null,
): any => {
    if (
        selectedNode &&
        Object.prototype.hasOwnProperty.call(selectedNode, 'nodeInfo') &&
        Array.isArray(matchingNodes) &&
        matchingNodes.length > 1
    ) {
        UDAConsoleLogger.info(selectedNode, 4);

        const ranked = rankByPosition(
            matchingNodes,
            selectedNode,
            recordedLocator,
        );
        return ranked.winner ?? false;
    }

    return false;
};
