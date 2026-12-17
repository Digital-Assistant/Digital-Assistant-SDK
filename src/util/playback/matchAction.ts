/*
This module is responsible for matching the action of a recorded node with a live DOM element
and then invoking the appropriate action, such as clicking, focusing, or displaying a tooltip.
It serves as a core component of the playback engine, interpreting recorded user interactions
and applying them to the current web page. This involves handling a wide variety of DOM elements
and their specific behaviors, often guiding the user with tooltips.
*/

import { getRuntimeConfig, RuntimeConfig } from '../../config/environment';
import { inArray } from '../inArray';
import {
    checkNodeValues,
    nodeConfig,
    simulateHover,
    simulateMouseLeave,
} from '../node';
import { addToolTip, removeToolTip } from '../notification';
import { handleButtonAction } from './handlers/buttonHandler';
import { handleDefaultAction } from './handlers/defaultHandler';
import {
    handleCheckboxTagAction,
    handleOptionAction,
    handleSelectAction,
    handleTextareaAction,
} from './handlers/formControlHandler';
import { handleInputAction } from './handlers/inputHandler';
import { handleSpanAction } from './handlers/spanHandler';
import { PlaybackActionContext, PlaybackActionHandler } from './handlers/types';
import {
    handleCkeditorAction,
    handleNgSelectAction,
} from './handlers/widgetHandler';
import { mapSelectedElementAction } from './mapSelectedElementAction';
import { matchLLMInputToNode } from './matchLLMInputToNode';
import { readSelectedRecordFromStore } from './playbackStorage';

const SPECIAL_WIDGET_TYPES = ['textEditors', 'dropDowns', 'datePicker'];

const TAG_HANDLERS: Record<string, PlaybackActionHandler> = {
    input: handleInputAction,
    textarea: handleTextareaAction,
    select: handleSelectAction,
    option: handleOptionAction,
    checkbox: handleCheckboxTagAction,
    button: handleButtonAction,
    span: handleSpanAction,
    ckeditor: handleCkeditorAction,
    'ng-select': handleNgSelectAction,
};

interface RecordedNodeData {
    meta?: {
        slowPlaybackTime?: string;
        inputType?: string;
        selectedElement?: {
            systemTag: string;
        };
    };
}

interface RecordingDetailsLike {
    additionalParams?: {
        slowPlaybackTime?: string;
    };
}

const resolveTimeToInvoke = (
    recordedNodeData: RecordedNodeData,
    selectedRecordingDetails: RecordingDetailsLike | undefined,
    runtimeConfig: RuntimeConfig,
): number => {
    let playBackDelayTime = 3;
    if (runtimeConfig.enableSlowReplay) {
        if (recordedNodeData?.meta?.slowPlaybackTime) {
            playBackDelayTime = parseInt(
                recordedNodeData.meta.slowPlaybackTime,
            );
        } else if (
            selectedRecordingDetails?.additionalParams?.slowPlaybackTime
        ) {
            playBackDelayTime = parseInt(
                selectedRecordingDetails.additionalParams.slowPlaybackTime,
            );
        }
    }
    return playBackDelayTime * 1000;
};

const tryHandleConfiguredAction = (
    context: PlaybackActionContext,
    recordedNodeData: RecordedNodeData,
    selectedRecordingDetails: unknown,
    runtimeConfig: RuntimeConfig,
): boolean => {
    const { node, selectedNode, navigationData, timeToInvoke } = context;

    if (runtimeConfig.enableAISearch && recordedNodeData?.meta?.inputType) {
        const invokedNodeFromLLM = matchLLMInputToNode(
            node,
            selectedNode as { objectdata: string },
            selectedRecordingDetails as Record<string, unknown> | undefined,
            timeToInvoke,
        );
        if (invokedNodeFromLLM) {
            return true;
        }
    }

    const selectedElement = recordedNodeData?.meta?.selectedElement;
    if (
        runtimeConfig.enableNodeTypeSelection &&
        selectedElement &&
        selectedElement.systemTag.trim() !== 'others'
    ) {
        return mapSelectedElementAction(
            node,
            selectedNode,
            navigationData,
            recordedNodeData,
            timeToInvoke,
        );
    }

    return false;
};

const tryHandleSpecialWidgets = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): boolean => {
    if (SPECIAL_WIDGET_TYPES.some((type) => checkNodeValues(node, type))) {
        addToolTip(
            node,
            node,
            selectedNode,
            navigationData,
            false,
            false,
            false,
        );
        return true;
    }

    if (
        inArray(node.nodeName.toLowerCase(), nodeConfig.ignoreNodesFromIndexing)
    ) {
        addToolTip(
            node,
            node.parentNode,
            selectedNode,
            navigationData,
            false,
            false,
            false,
        );
        return true;
    }

    return false;
};

/**
 * Matches the action of a recorded node to a live DOM element and performs the corresponding action.
 * This function handles various element types and their specific interactions during playback,
 * such as displaying tooltips, clicking, or focusing elements. It determines the correct action
 * based on the node's tag, type, and CSS classes.
 *
 * @param node The live DOM element that matches the recorded node. This is the element on the current page to interact with.
 * @param selectedNode The recorded node object from the stored navigation sequence, containing its original data and metadata.
 * @param selectedRecordingDetails The currently selected recording details containing playback parameters.
 */
export const matchAction = (
    node: any,
    selectedNode: any,
    selectedRecordingDetails: any,
) => {
    if (!node || typeof selectedNode?.objectdata !== 'string') {
        return;
    }

    const recordedNodeData: RecordedNodeData = JSON.parse(
        selectedNode.objectdata,
    );
    const runtimeConfig = getRuntimeConfig();
    const timeToInvoke = resolveTimeToInvoke(
        recordedNodeData,
        selectedRecordingDetails,
        runtimeConfig,
    );

    removeToolTip();
    simulateHover(node);
    simulateMouseLeave(node);

    const navigationData = readSelectedRecordFromStore();
    const context: PlaybackActionContext = {
        node,
        selectedNode,
        navigationData,
        timeToInvoke,
    };

    if (
        tryHandleConfiguredAction(
            context,
            recordedNodeData,
            selectedRecordingDetails,
            runtimeConfig,
        )
    ) {
        return;
    }

    if (tryHandleSpecialWidgets(context)) {
        return;
    }

    const tagName = node.nodeName.toLowerCase();
    const handler = Object.prototype.hasOwnProperty.call(TAG_HANDLERS, tagName)
        ? TAG_HANDLERS[tagName]
        : handleDefaultAction;
    handler(context);
};
