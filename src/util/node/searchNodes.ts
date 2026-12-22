import type { RecordedObjectData } from '../../models/RecordedObjectData';
import { UDAConsoleLogger } from '../error/error-log';
import { compareNodes } from './compareNodes';
import { getObjData } from './getObjData';
import {
    isExcludedPlaybackElement,
    preferRenderedCandidates,
} from './isRendered';
import {
    contradictsAllRecordedAttributes,
    narrowCandidates,
    type RecordedNodeLike,
} from './narrowCandidates';
import { nodeConfig } from './nodeConfig';
import { processDistanceOfNodes } from './processDistanceOfNodes';

interface DomJsonModule {
    toJSON: (
        node: HTMLElement,
        options: { serialProperties: boolean },
    ) => { node: { nodeName: string } };
}

interface MatchScore {
    matched: number;
    count: number;
    innerTextFlag: boolean;
    innerChildNodes: number;
}

// Cache for domJSON module to avoid repeated dynamic imports
let domJSONModule: DomJsonModule | null = null;

const loadDomJson = async (): Promise<DomJsonModule> => {
    if (!domJSONModule) {
        const domJSON = (await import('domjson')) as unknown as {
            default?: DomJsonModule;
        } & DomJsonModule;
        domJSONModule = domJSON.default || domJSON;
    }
    return domJSONModule;
};

const isCandidateScoreMatch = (
    compareNode: { node: { nodeName: string } },
    recordedNodeData: RecordedObjectData,
    match: MatchScore,
): boolean => {
    if (compareNode.node.nodeName !== recordedNodeData.node?.nodeName) {
        return false;
    }

    if (
        match.innerTextFlag &&
        Math.abs(match.matched - match.count) <=
            match.innerChildNodes * nodeConfig.innerTextWeight
    ) {
        return true;
    }

    if (match.matched === match.count) {
        return true;
    }

    return (
        recordedNodeData.node?.nodeName === 'CKEDITOR' &&
        match.matched + 1 >= match.count
    );
};

const addUniqueNode = (
    matchNodes: HTMLElement[],
    candidateNode: HTMLElement,
): void => {
    const alreadyExists = matchNodes.some((existing) =>
        existing.isSameNode(candidateNode),
    );
    if (!alreadyExists) {
        matchNodes.push(candidateNode);
    }
};

const logPlaybackRefusal = (
    filter: string,
    eligibleCount: number,
    matchedCount: number,
    renderedCount: number,
    remainingCount: number,
): void => {
    UDAConsoleLogger.info(
        `Playback match refused: filter=${filter} eligible=${eligibleCount} matched=${matchedCount} rendered=${renderedCount} candidates=${remainingCount}`,
        2,
    );
};

const disambiguateMatchedNodes = (
    matchNodes: HTMLElement[],
    recordedNode: RecordedNodeLike,
    recordedNodeData: RecordedObjectData,
    isPersonalNode: boolean,
    eligibleCount: number,
    excludedCount: number,
): HTMLElement | null => {
    if (matchNodes.length === 0) {
        logPlaybackRefusal(
            eligibleCount === 0 && excludedCount > 0
                ? 'excluded-elements'
                : 'no-structural-match',
            eligibleCount,
            0,
            0,
            0,
        );
        return null;
    }

    const renderedResult = preferRenderedCandidates(matchNodes);
    const renderedOrFallback = renderedResult.candidates;

    const candidates =
        renderedOrFallback.length > 1
            ? narrowCandidates(
                  renderedOrFallback,
                  recordedNode,
                  recordedNodeData,
                  isPersonalNode,
              )
            : renderedOrFallback;

    const consistentCandidates = candidates.filter(
        (candidate) =>
            !contradictsAllRecordedAttributes(
                candidate,
                recordedNode,
                recordedNodeData,
                isPersonalNode,
            ),
    );

    if (consistentCandidates.length === 0) {
        logPlaybackRefusal(
            candidates.length === 1
                ? 'sole-candidate-contradiction'
                : 'all-candidates-contradiction',
            eligibleCount,
            matchNodes.length,
            renderedResult.renderedCount,
            candidates.length,
        );
        return null;
    }

    if (consistentCandidates.length === 1) {
        return consistentCandidates[0];
    }

    const selected =
        (recordedNodeData.locator
            ? processDistanceOfNodes(
                  consistentCandidates,
                  recordedNodeData.node,
                  recordedNodeData.locator,
              )
            : processDistanceOfNodes(
                  consistentCandidates,
                  recordedNodeData.node,
              )) || null;
    if (!selected) {
        logPlaybackRefusal(
            renderedResult.usedRenderedFilter
                ? 'rendered-distance'
                : 'distance',
            eligibleCount,
            matchNodes.length,
            renderedResult.renderedCount,
            consistentCandidates.length,
        );
    }
    return selected;
};

/**
 * Legacy logic for searching for a recorded DOM element among a list of candidate elements.
 * This function attempts to find the best match for a `recordedNode` within `compareElements`.
 *
 * Note: Uses dynamic import to avoid loading domjson in service worker contexts.
 * Changed to async to support dynamic imports.
 *
 * @param recordedNode The node object from a recording, containing metadata and object data.
 * @param compareElements An array of candidate elements to compare against the recorded node.
 * @returns A promise that resolves to the DOM element that is considered the best match, or `null` if no suitable match is found.
 */
export const searchNodes = async (
    recordedNode: any,
    compareElements: any,
): Promise<any> => {
    const domJSON = await loadDomJson();
    const recordedNodeData: RecordedObjectData = getObjData(
        recordedNode?.node?.objectdata,
    );
    const isPersonalNode = Boolean(
        recordedNodeData.meta &&
        Object.prototype.hasOwnProperty.call(
            recordedNodeData.meta,
            'isPersonal',
        ) &&
        recordedNodeData.meta.isPersonal,
    );

    const matchNodes: HTMLElement[] = [];
    let eligibleCount = 0;
    let excludedCount = 0;

    for (const searchNode of compareElements) {
        const candidateNode = searchNode?.node as HTMLElement | undefined;
        if (!candidateNode || isExcludedPlaybackElement(candidateNode)) {
            excludedCount += 1;
            continue;
        }

        eligibleCount += 1;
        const compareNode = domJSON.toJSON(candidateNode, {
            serialProperties: true,
        });
        const match: MatchScore = compareNodes(
            compareNode.node,
            recordedNodeData.node,
            isPersonalNode,
        );

        if (isCandidateScoreMatch(compareNode, recordedNodeData, match)) {
            addUniqueNode(matchNodes, candidateNode);
        }
    }

    return disambiguateMatchedNodes(
        matchNodes,
        recordedNode,
        recordedNodeData,
        isPersonalNode,
        eligibleCount,
        excludedCount,
    );
};
