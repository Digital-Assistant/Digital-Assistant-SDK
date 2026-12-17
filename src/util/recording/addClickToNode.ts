import { addEvent } from './addEvent';
import { UDAErrorLogger } from '../error/error-log';

interface TrackableNode {
    classList?: Pick<DOMTokenList, 'contains'>;
    addedClickRecord?: boolean;
    outerHTML?: string;
}

const isExcludedOrRecorded = (node: TrackableNode): boolean => {
    if (node.classList && node.classList.contains('uda_exclude')) {
        return true;
    }
    return (
        Object.prototype.hasOwnProperty.call(node, 'addedClickRecord') &&
        node.addedClickRecord === true
    );
};

/**
 * Attaches a click event listener to a given DOM node if it's not already excluded or processed.
 * This function handles different types of HTML elements and ensures that a click event
 * is recorded for interactive elements.
 *
 * @param node The DOM node to which the click event listener should be added.
 * @returns The node after potentially adding the click event, or `undefined` if the node is excluded.
 */
export const addClickToNode = <T extends TrackableNode = HTMLElement>(
    node: T,
): T | undefined => {
    try {
        if (isExcludedOrRecorded(node)) {
            return;
        }

        if (node.classList && node.classList.contains('select2-selection')) {
            addEvent(node as unknown as EventTarget, 'focus');
            node.addedClickRecord = true;
            return;
        }

        addEvent(node as unknown as EventTarget, 'click');
        node.addedClickRecord = true;
        return node;
    } catch (e) {
        UDAErrorLogger.error(
            'Unable to add click to node ' + node.outerHTML + ' ',
            e,
        );
    }
};
