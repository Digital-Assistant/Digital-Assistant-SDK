import type { RecordedNodeLocator } from '../../models/RecordedObjectData';
import { UDAConsoleLogger } from '../error';
import { getAbsoluteOffsets, processDistanceOfNodes } from '../node';
import { addToolTip } from '../notification';
import { translate } from '../translate';
import { invokeNextNode } from './invokeNextNode';
import { readSelectedRecordFromStore } from './playbackStorage';
import { setInputValue } from './setInputValue';

const TEXT_INPUT_TYPES = ['text', 'email', 'tel', 'number', 'search', 'url'];

interface LlmInputEntry {
    Input: string;
    InputValue: string;
    found: boolean | string;
}

interface RecordedElementSnapshot {
    nodeName?: string;
    offset?: { x: number; y: number } | null;
}

interface RecordedNodePayload {
    meta?: { inputType?: string };
    node?: RecordedElementSnapshot;
    locator?: RecordedNodeLocator | null;
}

interface RecordingDetailsWithInputs {
    matchedRecording?: {
        inputValues?: LlmInputEntry[];
    };
}

const findMatchingLlmInput = (
    recordedNodeData: RecordedNodePayload,
    selectedRecordingDetails: RecordingDetailsWithInputs | undefined,
): LlmInputEntry | null => {
    const inputType = recordedNodeData?.meta?.inputType;
    const inputValues = selectedRecordingDetails?.matchedRecording?.inputValues;

    if (!inputType || !inputValues || inputValues.length === 0) {
        return null;
    }

    const llmInput = Array.from(inputValues).find(
        (inputValue) => inputValue.Input.trim() === inputType.trim(),
    );
    if (!llmInput) {
        return null;
    }

    // `found` arrives as the string 'True' (any case) or as a boolean
    const found = String(llmInput.found).toLowerCase() === 'true';
    if (!found || !llmInput.InputValue) {
        return null;
    }

    return llmInput;
};

const checkMatchingGroupInput = (
    type: 'checkbox' | 'radio',
    name: string,
    expectedValue: string,
): boolean => {
    let matched = false;
    const inputs = document.querySelectorAll<HTMLInputElement>(
        `input[type="${type}"][name="${name}"]`,
    );
    inputs.forEach((input) => {
        if (input.value === expectedValue) {
            input.checked = true;
            matched = true;
        }
    });
    return matched;
};

const applyInputControlValue = (
    node: HTMLInputElement,
    selectedNode: unknown,
    navigationData: unknown,
    inputValue: string,
): boolean => {
    // An input without a type attribute is a text input
    const inputType = (node.getAttribute('type') ?? 'text').toLowerCase();

    if (TEXT_INPUT_TYPES.includes(inputType)) {
        addToolTip(node, node, selectedNode, navigationData, false, true, true);
        setInputValue(node, inputValue);
        return true;
    }

    if (inputType === 'date') {
        addToolTip(
            node,
            node,
            selectedNode,
            navigationData,
            false,
            false,
            false,
        );
        setInputValue(node, inputValue);
        return true;
    }

    if (inputType === 'checkbox' || inputType === 'radio') {
        addToolTip(
            node,
            node.parentNode,
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
        return checkMatchingGroupInput(inputType, node.name, inputValue);
    }

    return false;
};

const applySelectControlValue = (
    node: HTMLSelectElement,
    selectedNode: unknown,
    navigationData: unknown,
    inputValue: string,
    timeToInvoke: number,
): boolean => {
    addToolTip(
        node,
        node,
        selectedNode,
        navigationData,
        false,
        false,
        false,
        translate('highLightText'),
        false,
        true,
    );
    let performedAction = false;
    for (let i = 0; i < node.options.length; i++) {
        if (node.options[i].value === inputValue) {
            node.options[i].selected = true;
            const event = new Event('change');
            node.dispatchEvent(event);
            invokeNextNode(node, timeToInvoke);
            performedAction = true;
        }
    }
    return performedAction;
};

const applyLlmValueToControl = (
    node: HTMLElement,
    selectedNode: unknown,
    navigationData: unknown,
    inputValue: string,
    timeToInvoke: number,
): boolean => {
    switch (node.nodeName.toLowerCase()) {
        case 'input':
            return applyInputControlValue(
                node as HTMLInputElement,
                selectedNode,
                navigationData,
                inputValue,
            );
        case 'select':
            return applySelectControlValue(
                node as HTMLSelectElement,
                selectedNode,
                navigationData,
                inputValue,
                timeToInvoke,
            );
        case 'textarea':
            addToolTip(
                node,
                node.parentNode,
                selectedNode,
                navigationData,
                false,
                false,
                true,
            );
            setInputValue(node as unknown as HTMLInputElement, inputValue);
            return true;
        default:
            return false;
    }
};

const findFallbackElementByTextAndDistance = (
    originalElement: RecordedElementSnapshot | undefined,
    inputValue: string,
    recordedLocator?: RecordedNodeLocator | null,
): HTMLElement | null => {
    if (!originalElement?.nodeName) {
        return null;
    }

    const expectedTag = originalElement.nodeName.toLowerCase();
    const expectedText = inputValue.trim().toLowerCase();
    const nodes = document.querySelectorAll<HTMLElement>(
        originalElement.nodeName.trim(),
    );
    const matchedElements: HTMLElement[] = [];

    for (const compareElement of Array.from(nodes)) {
        if (
            compareElement.nodeName.toLowerCase() !== expectedTag ||
            compareElement.textContent?.trim().toLowerCase() !== expectedText
        ) {
            continue;
        }

        if (originalElement.offset) {
            const offsets = getAbsoluteOffsets(compareElement);
            if (
                offsets.x === originalElement.offset.x &&
                offsets.y === originalElement.offset.y
            ) {
                return compareElement;
            }
        }
        matchedElements.push(compareElement);
    }

    if (matchedElements.length === 1) {
        return matchedElements[0];
    }

    if (matchedElements.length > 1) {
        return (
            (recordedLocator
                ? processDistanceOfNodes(
                      matchedElements,
                      originalElement,
                      recordedLocator,
                  )
                : processDistanceOfNodes(matchedElements, originalElement)) ||
            null
        );
    }

    return null;
};

/**
 * Matches LLM input to a DOM node and performs the appropriate action.
 *
 * @param node - The current DOM node to process.
 * @param selectedNode - The node data selected for matching.
 * @param selectedRecordingDetails - Details of the recording to match against.
 * @param timeToInvoke - Time delay before invoking the next node action.
 * @returns A boolean indicating if an action was performed.
 */
export const matchLLMInputToNode = (
    node: HTMLElement,
    selectedNode: { objectdata: string },
    selectedRecordingDetails: RecordingDetailsWithInputs | undefined,
    timeToInvoke: number,
): boolean => {
    try {
        const recordedNodeData: RecordedNodePayload = JSON.parse(
            selectedNode.objectdata,
        );
        const navigationData = readSelectedRecordFromStore();
        const llmInput = findMatchingLlmInput(
            recordedNodeData,
            selectedRecordingDetails,
        );

        if (!llmInput) {
            return false;
        }

        if (
            applyLlmValueToControl(
                node,
                selectedNode,
                navigationData,
                llmInput.InputValue,
                timeToInvoke,
            )
        ) {
            UDAConsoleLogger.info('Performed action');
            return true;
        }

        const finalMatchElement = findFallbackElementByTextAndDistance(
            recordedNodeData?.node,
            llmInput.InputValue,
            recordedNodeData?.locator,
        );

        if (!finalMatchElement) {
            return false;
        }

        addToolTip(
            finalMatchElement,
            finalMatchElement,
            selectedNode,
            navigationData,
            false,
            false,
            false,
            translate('highLightText'),
            false,
            true,
        );
        invokeNextNode(finalMatchElement, timeToInvoke);
        return true;
    } catch {
        return false;
    }
};
