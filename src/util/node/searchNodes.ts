import { compareNodes } from './compareNodes';
import { getClickedInputLabels } from './getClickedInputLabels';
import { getObjData } from './getObjData';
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

interface RecordedNodePayload {
    node: { nodeName: string };
    meta?: { isPersonal?: boolean };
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
    recordedNodeData: RecordedNodePayload,
    match: MatchScore,
): boolean => {
    if (compareNode.node.nodeName !== recordedNodeData.node.nodeName) {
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
        recordedNodeData.node.nodeName === 'CKEDITOR' &&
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

const disambiguateMatchedNodes = (
    matchNodes: HTMLElement[],
    recordedNode: { clickednodename?: string },
    recordedNodeData: RecordedNodePayload,
): HTMLElement | null => {
    if (matchNodes.length === 0) {
        return null;
    }

    if (matchNodes.length === 1) {
        return matchNodes[0];
    }

    const labelMatches = matchNodes.filter((matchNode) => {
        if (!matchNode) {
            return false;
        }
        const inputLabels = getClickedInputLabels(matchNode);
        return (
            inputLabels === recordedNode.clickednodename ||
            Boolean(
                matchNode.classList &&
                matchNode.classList.contains('expand-button'),
            )
        );
    });

    const candidates = labelMatches.length > 0 ? labelMatches : matchNodes;

    if (candidates.length === 1) {
        return candidates[0];
    }

    return processDistanceOfNodes(candidates, recordedNodeData.node) || null;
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
    const recordedNodeData: RecordedNodePayload = getObjData(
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

    for (const searchNode of compareElements) {
        const compareNode = domJSON.toJSON(searchNode.node, {
            serialProperties: true,
        });
        const match: MatchScore = compareNodes(
            compareNode.node,
            recordedNodeData.node,
            isPersonalNode,
        );

        if (isCandidateScoreMatch(compareNode, recordedNodeData, match)) {
            addUniqueNode(matchNodes, searchNode.node);
        }
    }

    return disambiguateMatchedNodes(matchNodes, recordedNode, recordedNodeData);
};
