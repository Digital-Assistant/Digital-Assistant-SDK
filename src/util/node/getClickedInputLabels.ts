// This module provides a function to get descriptive labels for a clicked input-like element.

import { getLabelsForInputElement } from './getLabelsForInputElement';
import { getSelectedTextFromSelectBox } from './getSelectedTextFromSelectBox';
import { getNodeLabels } from './getNodeLabels';

const joinLabelTexts = (textLabels: Array<{ text: unknown }>): string => {
    if (!textLabels || textLabels.length === 0) {
        return '';
    }
    return textLabels.map((item) => item.text).toString();
};

const resolveNodeLabel = (
    node: HTMLElement,
    nodeName: string,
    selectchange: boolean,
): string => {
    if (nodeName === 'select') {
        if (selectchange) {
            return getSelectedTextFromSelectBox(node);
        }
        return joinLabelTexts(getNodeLabels(node, [], 1, true, false, true));
    }

    if (nodeName === 'input' || nodeName === 'textarea') {
        return joinLabelTexts(getNodeLabels(node, [], 1, true, true, true));
    }

    if (nodeName === 'img') {
        return joinLabelTexts(getNodeLabels(node, [], 1, true, false, true));
    }

    if (!node?.children?.length && node?.innerText?.trim()?.length > 0) {
        return node.innerText;
    }

    return joinLabelTexts(getNodeLabels(node, [], 1, false, true, true));
};

/**
 * Retrieves a descriptive label for a clicked input-like element.
 * This function handles different types of elements (e.g., select, input, textarea, img)
 * and uses various strategies to find the most appropriate label.
 *
 * @param node The HTML element that was clicked.
 * @param fromDocument A boolean flag retained for public signature compatibility.
 * @param selectchange A boolean flag indicating if the event was a change event on a select element.
 * @returns A string containing the determined label, or `null` if no node is provided.
 */
export const getClickedInputLabels = (
    node: HTMLElement,
    fromDocument = false,
    selectchange = false,
) => {
    void fromDocument;
    if (!node) {
        return null;
    }

    try {
        const inputLabels = getLabelsForInputElement(node);
        if (inputLabels) {
            return inputLabels;
        }
    } catch {
        // Ignore errors and proceed with other strategies.
    }

    return resolveNodeLabel(node, node.nodeName.toLowerCase(), selectchange);
};
