import { inArray } from '../inArray';
import { processNodeForClickData } from '../node/processNodeForClickData';
import { CONFIG } from '../../config';
import { getNodeInfo, nodeConfig } from '../node';
import { getAbsoluteOffsets } from '../node/getAbsoluteOffsets';
import { buildNodeLocator } from '../node/nodeLocator';
import mapClickedElementToHtmlFormElement from './mapClickedElementToHtmlFormElement';
import { UDAConsoleLogger, UDAErrorLogger } from '../error/error-log';
import type {
    RecordedObjectData,
    RecordedStepMeta,
    SerializedDomNode,
} from '../../models/RecordedObjectData';
import type { UserClickNode } from '../../models/RecordingModels';

type MutableSerializedNode = SerializedDomNode & {
    addedClickRecord?: unknown;
    hasClick?: unknown;
    udaIgnoreChildren?: unknown;
    udaIgnoreClick?: unknown;
};

interface NodeInfoWithScreen {
    screenSize: {
        screen: {
            width?: number;
            height?: number;
        };
    };
    [key: string]: unknown;
}

/**
 * Saves click data for a given node to be sent to a REST service.
 * This function processes the clicked node, extracts relevant information,
 * and formats it into a structured object suitable for recording user interactions.
 *
 * @param node The clicked HTML element.
 * @param text The text content or label associated with the clicked element.
 * @param meta The metadata associated with the clicked element, including system-detected properties.
 * @returns A promise that resolves to the formatted click data object.
 * @throws Error if required parameters are missing.
 */
export interface SavedClickData extends UserClickNode {
    domain: string;
    urlpath: string;
    clickednodename: string;
    html5: number;
    clickedpath: string;
    objectdata: string;
}

export const saveClickData = async (
    node: Element | HTMLElement | null | undefined,
    text: string,
    meta: RecordedStepMeta | Record<string, unknown> | unknown,
): Promise<SavedClickData | false> => {
    try {
        const htmlNode = node as HTMLElement | null | undefined;
        const stepMeta = meta as RecordedStepMeta | null | undefined;
        if (!htmlNode || !text || !stepMeta) {
            throw new Error('Required parameters are missing');
        }

        // Capture live rendered innerText before processNodeForClickData clones detached.
        const liveInnerText =
            htmlNode.isConnected && typeof htmlNode.innerText === 'string'
                ? htmlNode.innerText
                : undefined;

        // Process the node to get its JSON representation.
        const objectData: RecordedObjectData =
            await processNodeForClickData(htmlNode);

        // Assign the provided meta object to the processed node data.
        objectData.meta = stepMeta;
        if (
            typeof objectData.meta.originalLabel !== 'string' ||
            objectData.meta.originalLabel.trim() === ''
        ) {
            objectData.meta.originalLabel = text;
        }
        objectData.meta.locatorVersion = 2;

        const serializedNode = (objectData.node ?? {}) as MutableSerializedNode;
        objectData.node = serializedNode;
        if (liveInnerText !== undefined) {
            serializedNode.innerText = liveInnerText;
        }

        // Remove unwanted attributes that are internal to the recording process.
        delete serializedNode.addedClickRecord;
        delete serializedNode.hasClick;
        delete serializedNode.udaIgnoreChildren;
        delete serializedNode.udaIgnoreClick;

        // Handle special nodes by assigning a custom display text if configured.
        const lowerNodeName = htmlNode.nodeName.toLowerCase();
        const customSpecialNames =
            nodeConfig.customNameForSpecialNodes as Record<string, string>;
        if (
            inArray(lowerNodeName, nodeConfig.ignoreNodesFromIndexing) &&
            Object.prototype.hasOwnProperty.call(
                customSpecialNames,
                lowerNodeName,
            )
        ) {
            objectData.meta.displayText = customSpecialNames[lowerNodeName];
        }

        // Set additional properties like outerHTML if not already present.
        if (!serializedNode.outerHTML) {
            serializedNode.outerHTML = htmlNode.outerHTML;
        }

        // Get absolute offsets and node information for accurate positioning.
        objectData.offset = getAbsoluteOffsets(htmlNode);
        const nodeInfo = getNodeInfo(htmlNode) as unknown as NodeInfoWithScreen;
        serializedNode.nodeInfo = nodeInfo;

        // Check for valid screen size information; if missing, return false to prevent saving incomplete data.
        if (
            nodeInfo &&
            (!nodeInfo.screenSize.screen.width ||
                !nodeInfo.screenSize.screen.height)
        ) {
            return false;
        }

        // If node type detection is enabled, map the clicked element to an HTML form element type.
        const { enableNodeTypeChangeSelection } = CONFIG;
        if (enableNodeTypeChangeSelection) {
            const systemDetected = mapClickedElementToHtmlFormElement(htmlNode);
            objectData.meta.systemDetected = systemDetected;
            // If a specific input element type is detected (not 'others'), set it as the selected element.
            if (systemDetected.inputElement !== 'others') {
                objectData.meta.selectedElement = systemDetected;
            }
        }

        // Build additive v2 root locator metadata and structural clickedpath (outside objectData.node).
        const { locator, clickedpath } = buildNodeLocator(htmlNode, {
            isPersonal: Boolean(objectData.meta.isPersonal),
        });
        objectData.locator = locator;

        UDAConsoleLogger.info(objectData, 3);

        // Serialize the processed data to a JSON string.
        const jsonString = JSON.stringify(objectData);
        UDAConsoleLogger.info(jsonString, 1);

        // Return the final formatted data object.
        return {
            domain: window.location.host,
            urlpath: window.location.pathname,
            clickednodename: text,
            html5: 0, // Legacy field, typically 0.
            clickedpath,
            objectdata: jsonString,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Log any errors that occur during the process.
        UDAErrorLogger.error(`Error in saveClickData: ${message}`, error);
        throw error; // Re-throw the error to indicate failure.
    }
};
