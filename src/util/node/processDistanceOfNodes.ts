/**
 * Node Distance Processing Utility Module
 *
 * This module provides functionality for finding the closest matching node from a set
 * of candidate nodes based on coordinate proximity and node information similarity.
 * It implements an optimized algorithm that prioritizes exact coordinate matches
 * before falling back to distance-based calculations for optimal performance.
 *
 * The algorithm uses a two-phase approach:
 * 1. Fast path: Check for exact coordinate matches (x or y axis alignment).
 * 2. Fallback: Calculate actual distances and find the minimum.
 */

// Import required utilities for coordinate calculation and spatial ranking.
import type { RecordedNodeLocator } from '../../models/RecordedObjectData';
import { getAbsoluteOffsets } from './getAbsoluteOffsets';
import { rankByPosition } from './rankByPosition';
import { UDAConsoleLogger } from '../error/error-log';

/**
 * Processes a collection of matching nodes to find the one closest to a selected reference node.
 *
 * This function implements an intelligent node selection algorithm that finds the best matching
 * node from a collection of candidates based on spatial proximity. It uses coordinate-based
 * matching with a fallback to layout-aware spatial ranking (`rankByPosition`).
 *
 * @param {Array} matchingNodes - An array of candidate DOM nodes to evaluate for proximity.
 *                                Each node should be a valid HTMLElement with positioning data.
 * @param {Object} selectedNode - A reference node object containing positioning and metadata.
 *                                Expected structure: { nodeInfo: Object, offset: {x, y} }.
 * @param {RecordedNodeLocator | null} recordedLocator - Optional v2 root locator metadata for
 *                                fixed/sticky and container-width-aware ranking.
 *
 * @returns {HTMLElement|false} Returns the closest matching node from the candidates array,
 *                              or `false` if validation fails or ranking is ambiguous.
 */
export const processDistanceOfNodes = (
    matchingNodes: any,
    selectedNode: any,
    recordedLocator?: RecordedNodeLocator | null,
) => {
    // Primary validation: Ensure the selectedNode has the required `nodeInfo` property and that multiple candidates exist.
    if (
        selectedNode &&
        Object.prototype.hasOwnProperty.call(selectedNode, 'nodeInfo') &&
        Array.isArray(matchingNodes) &&
        matchingNodes.length > 1
    ) {
        UDAConsoleLogger.info(selectedNode, 4);

        // Phase 1: Legacy exact-offset check (retained until Step 4 removes dead offset branches).
        if (selectedNode.offset) {
            for (const node of matchingNodes) {
                const _offsets = getAbsoluteOffsets(node);
                if (
                    _offsets.x == selectedNode.offset.x ||
                    _offsets.y == selectedNode.offset.y
                ) {
                    return node;
                }
            }
        }

        // Phase 2: Layout-aware spatial ranking without page.height Y scaling.
        const ranked = rankByPosition(
            matchingNodes,
            selectedNode,
            recordedLocator,
        );
        return ranked.winner ?? false;
    } else {
        return false;
    }
};
