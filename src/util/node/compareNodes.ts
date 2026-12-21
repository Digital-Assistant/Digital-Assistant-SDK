// This module provides a function for recursively comparing two DOM nodes represented as JSON objects.
// It is used to match a recorded node with a node from the current DOM during playback.

import { nodeConfig } from './nodeConfig';
import { jaroWinkler } from 'jaro-winkler-typescript';
import { getRuntimeConfig } from '../../config/environment';
import { specialNodes } from '../specialNodes';

const DYNAMIC_IGNORE_TOKENS = ['_ngcontent', 'jQuery', '__zone_symbol__'];
const FRAMEWORK_IGNORE_PREFIXES = [
    '__reactfiber',
    '__reactprops',
    '__ng',
    '__vue',
    '_ngcontent',
    '_nghost',
];
const ARIA_ATTRIBUTE_PATTERN = /^aria([A-Z]|-)/;
const BUNDLED_IGNORE_ATTRS = new Set(
    specialNodes.ignoreDuringCompare.attributes.map((attr) =>
        attr.toLowerCase(),
    ),
);
const DOMAIN_URL_ATTRIBUTES = ['origin', 'href', 'host', 'hostname', 'search'];
const SELECT_VOLATILE_PROPERTIES = new Set([
    'childnodes',
    'childelementcount',
    'innertext',
    'outertext',
    'textcontent',
    'length',
    'options',
    'selectedoptions',
    'selectedindex',
    'value',
]);

interface UnmatchedEntry {
    key: string;
    compareNodeValues: unknown;
    recordedNodeValues: unknown;
}

interface CompareMatch {
    count: number;
    matched: number;
    unmatched: UnmatchedEntry[];
    innerTextFlag: boolean;
    innerChildNodes: number;
}

const hasOwn = (obj: unknown, key: string): boolean =>
    obj !== null &&
    typeof obj === 'object' &&
    Object.prototype.hasOwnProperty.call(obj, key);

const shouldIgnoreAttribute = (key: string): boolean => {
    const lowerKey = key.toLowerCase();

    const dynamicPatterns: unknown[] =
        nodeConfig.ignoreDynamicAttributeText || [];
    const matchesDynamicPattern = dynamicPatterns.some(
        (pattern) =>
            typeof pattern === 'string' &&
            pattern.length > 0 &&
            key.includes(pattern),
    );
    if (matchesDynamicPattern) {
        return true;
    }

    if (
        FRAMEWORK_IGNORE_PREFIXES.some((prefix) => lowerKey.startsWith(prefix))
    ) {
        return true;
    }

    const isAriaLabel = lowerKey === 'aria-label' || lowerKey === 'arialabel';
    if (
        (!isAriaLabel && ARIA_ATTRIBUTE_PATTERN.test(key)) ||
        BUNDLED_IGNORE_ATTRS.has(lowerKey)
    ) {
        return true;
    }

    // Merge (union) window.udaSpecialNodes with the bundled ignore list so partial
    // server configs never drop default layout, ARIA, or framework ignores.
    const windowIgnoreAttrs: unknown =
        typeof window !== 'undefined'
            ? (
                  window as {
                      udaSpecialNodes?: {
                          ignoreDuringCompare?: { attributes?: unknown };
                      };
                  }
              )?.udaSpecialNodes?.ignoreDuringCompare?.attributes
            : undefined;
    if (
        Array.isArray(windowIgnoreAttrs) &&
        windowIgnoreAttrs.some(
            (attr) =>
                typeof attr === 'string' && attr.toLowerCase() === lowerKey,
        )
    ) {
        return true;
    }

    return DYNAMIC_IGNORE_TOKENS.some((token) => key.includes(token));
};

const differsOnlyInNumericSegments = (a: string, b: string): boolean => {
    if (a === b) {
        return false;
    }
    if (a.replace(/\d+/g, '') === b.replace(/\d+/g, '')) {
        return true;
    }
    const trailingA = a.match(/\d+$/)?.[0];
    const trailingB = b.match(/\d+$/)?.[0];
    return (
        trailingA !== undefined &&
        trailingB !== undefined &&
        trailingA !== trailingB
    );
};

const isSelectNode = (node: unknown): boolean =>
    hasOwn(node, 'nodeName') &&
    typeof (node as { nodeName?: unknown }).nodeName === 'string' &&
    (node as { nodeName: string }).nodeName.toUpperCase() === 'SELECT';

const normalizeClassName = (value: string): string =>
    value
        .replace(' ng-star-inserted', '')
        .replace('disabled', '')
        .replace('writeInput', '')
        .replace('undefined', '')
        .trim();

const compareClassNames = (
    key: string,
    candidateVal: string,
    recordedVal: string,
    match: CompareMatch,
): void => {
    const normalizedCandidate = normalizeClassName(candidateVal);
    const normalizedRecorded = normalizeClassName(recordedVal);
    if (
        normalizedCandidate === normalizedRecorded ||
        jaroWinkler(normalizedRecorded, normalizedCandidate) >
            nodeConfig.JARO_WEIGHT_PERSONAL
    ) {
        match.matched++;
        return;
    }
    match.unmatched.push({
        key,
        compareNodeValues: normalizedCandidate,
        recordedNodeValues: normalizedRecorded,
    });
};

const compareMissingTextProperty = (
    key: string,
    candidateVal: unknown,
    recordedVal: unknown,
    isPersonalNode: boolean,
    match: CompareMatch,
): void => {
    const trimmedRecorded =
        typeof recordedVal === 'string' ? recordedVal.trim() : '';
    if (
        trimmedRecorded === '' ||
        trimmedRecorded === 'null' ||
        isPersonalNode
    ) {
        match.matched++;
        return;
    }
    if (key === 'innerText') {
        match.count = match.count + nodeConfig.innerTextWeight;
    }
    match.unmatched.push({
        key,
        compareNodeValues: candidateVal,
        recordedNodeValues: recordedVal,
    });
};

const comparePresentProperty = (
    key: string,
    candidateVal: unknown,
    recordedVal: unknown,
    match: CompareMatch,
): boolean => {
    if (
        (key === 'class' || key === 'className') &&
        typeof candidateVal === 'string' &&
        typeof recordedVal === 'string'
    ) {
        compareClassNames(key, candidateVal, recordedVal, match);
        return true;
    }

    if (
        key === 'innerText' &&
        typeof candidateVal === 'string' &&
        typeof recordedVal === 'string' &&
        candidateVal.trim().toLowerCase() === recordedVal.trim().toLowerCase()
    ) {
        const trimmedRecorded = recordedVal.trim();
        if (trimmedRecorded.length > 0) {
            match.innerTextFlag = true;
            match.count = match.count + nodeConfig.innerTextWeight;
            match.matched = match.matched + 1 + nodeConfig.innerTextWeight;
        } else {
            match.matched++;
        }
        return true;
    }

    if (candidateVal === recordedVal) {
        match.matched++;
        return true;
    }

    if (
        key === 'href' &&
        typeof recordedVal === 'string' &&
        typeof candidateVal === 'string' &&
        recordedVal.includes(candidateVal)
    ) {
        match.matched++;
        return true;
    }

    if (key === 'id' || key === 'name') {
        if (
            typeof recordedVal === 'string' &&
            typeof candidateVal === 'string' &&
            !differsOnlyInNumericSegments(recordedVal, candidateVal) &&
            jaroWinkler(recordedVal, candidateVal) > 0.9
        ) {
            match.matched++;
            return true;
        }
        return false;
    }

    return false;
};

const compareScalarProperty = (
    key: string,
    candidateVal: unknown,
    recordedVal: unknown,
    hasCandidateKey: boolean,
    isPersonalNode: boolean,
    match: CompareMatch,
): void => {
    if (
        hasCandidateKey &&
        comparePresentProperty(key, candidateVal, recordedVal, match)
    ) {
        return;
    }

    if (
        (key === 'innerText' || key === 'outerText') &&
        typeof candidateVal === 'undefined'
    ) {
        compareMissingTextProperty(
            key,
            candidateVal,
            recordedVal,
            isPersonalNode,
            match,
        );
        return;
    }

    if (
        isPersonalNode &&
        nodeConfig.personalNodeIgnoreAttributes.includes(key)
    ) {
        if (key === 'innerText') {
            match.innerTextFlag = true;
            match.count = match.count + nodeConfig.innerTextWeight;
            match.matched = match.matched + 1 + nodeConfig.innerTextWeight;
        } else {
            match.matched++;
        }
        return;
    }

    if (
        getRuntimeConfig().enableForAllDomains &&
        DOMAIN_URL_ATTRIBUTES.includes(key)
    ) {
        match.matched++;
        return;
    }

    if (key === 'innerText') {
        match.count = match.count + nodeConfig.innerTextWeight;
    }

    match.unmatched.push({
        key,
        compareNodeValues: candidateVal,
        recordedNodeValues: recordedVal,
    });
};

const isNestedObjectPair = (
    compareNode: Record<string, unknown>,
    recordedNode: Record<string, unknown>,
    key: string,
): boolean =>
    hasOwn(compareNode, key) &&
    recordedNode[key] !== null &&
    compareNode[key] !== null &&
    typeof recordedNode[key] === 'object' &&
    typeof compareNode[key] === 'object';

/**
 * Recursively compares two nodes (a candidate node and a recorded node) to determine if they match.
 * The comparison is based on a scoring system that checks properties, attributes, and structure.
 *
 * @param compareNode The candidate node from the current DOM, as a JSON object.
 * @param recordedNode The node from the recording, as a JSON object.
 * @param isPersonalNode A boolean indicating if the comparison should use rules for "personal" nodes.
 * @param match An object that accumulates the matching score and other metadata during the comparison.
 * @returns An object containing the results of the comparison, including the total properties checked (`count`),
 *          the number of matched properties (`matched`), a list of unmatched properties (`unmatched`),
 *          and flags for special conditions like `innerTextFlag`.
 */
export const compareNodes = (
    compareNode: any,
    recordedNode: any,
    isPersonalNode = false,
    match: any = {
        count: 0,
        matched: 0,
        unmatched: [],
        innerTextFlag: false,
        innerChildNodes: 0,
    },
) => {
    const isSelectComparison =
        isSelectNode(recordedNode) || isSelectNode(compareNode);

    if (
        !isSelectComparison &&
        hasOwn(recordedNode, 'childNodes') &&
        Array.isArray(recordedNode.childNodes)
    ) {
        match.innerChildNodes =
            match.innerChildNodes + recordedNode.childNodes.length;
    }

    for (const key in recordedNode) {
        if (
            isSelectComparison &&
            SELECT_VOLATILE_PROPERTIES.has(key.toLowerCase())
        ) {
            continue;
        }

        if (shouldIgnoreAttribute(key)) {
            continue;
        }

        match.count++;

        if (isNestedObjectPair(compareNode, recordedNode, key)) {
            match.matched++;
            match = compareNodes(
                compareNode[key],
                recordedNode[key],
                isPersonalNode,
                match,
            );
            continue;
        }

        compareScalarProperty(
            key,
            compareNode[key],
            recordedNode[key],
            hasOwn(compareNode, key),
            isPersonalNode,
            match,
        );
    }

    return match;
};
