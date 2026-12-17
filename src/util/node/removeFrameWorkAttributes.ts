/**
 * This module provides functionality for removing framework-specific attributes and properties from a DOM node.
 * It helps in cleaning up the node to get a more generic representation, free of framework-specific clutter.
 */
import { FrameWorkAttributesConfig } from './FrameWorkAttributesConfig';

type MutableRecord = Record<string, unknown>;

const stripFrameworkDomProperties = (target: MutableRecord): void => {
    for (const frameWorkConfig of FrameWorkAttributesConfig) {
        for (const ignoreProperty of frameWorkConfig.list.domProperties) {
            if (Object.prototype.hasOwnProperty.call(target, ignoreProperty)) {
                delete target[ignoreProperty];
            }
        }

        for (const prefix of frameWorkConfig.list.domPropertiesStartsWith) {
            for (const key in target) {
                if (!Object.prototype.hasOwnProperty.call(target, key))
                    continue;
                if (key.indexOf(prefix) === 0) {
                    delete target[key];
                }
            }
        }
    }
};

const stripFrameworkAttributesFromElement = (
    element: Element,
    configuredAttributes: string[],
): void => {
    const attrs = Array.from(element.attributes ?? []);
    for (const attribute of attrs) {
        const name = (attribute as Attr | undefined)?.name ?? String(attribute);
        if (
            configuredAttributes.indexOf(name) !== -1 ||
            (typeof name === 'string' && name.toLowerCase().startsWith('data-'))
        ) {
            if (typeof element.removeAttribute === 'function') {
                element.removeAttribute(name);
            }
        }
    }
};

/**
 * Creates a deep clone of a DOM node and removes framework-specific attributes and properties from it.
 * This function iterates through a configuration of framework-specific identifiers and cleans the node
 * and its descendants.
 *
 * @param node The DOM node to be cleaned.
 * @returns A deep clone of the node with framework-specific attributes and properties removed.
 */
export const removeFrameWorkAttributes = <T = HTMLElement>(node: T): T => {
    const domNode = node as unknown as Node | null | undefined;
    // Create a deep clone of the node to avoid modifying the original DOM element.
    // If cloneNode is not available, it uses the node itself (less safe).
    const copiedNode = (
        typeof domNode?.cloneNode === 'function'
            ? domNode.cloneNode(true)
            : node
    ) as T;

    if (copiedNode && typeof copiedNode === 'object') {
        stripFrameworkDomProperties(copiedNode as unknown as MutableRecord);
    }

    const element = copiedNode as unknown as Element;

    for (const frameWorkConfig of FrameWorkAttributesConfig) {
        stripFrameworkAttributesFromElement(
            element,
            frameWorkConfig.list.attributes,
        );

        if (typeof element?.querySelectorAll === 'function') {
            for (const removeAttrib of frameWorkConfig.list.attributes) {
                element
                    .querySelectorAll('[' + removeAttrib + ']')
                    .forEach((descendant) => {
                        if (typeof descendant?.removeAttribute === 'function') {
                            descendant.removeAttribute(removeAttrib);
                        }
                    });
            }

            element.querySelectorAll('*').forEach((descendant) => {
                stripFrameworkAttributesFromElement(descendant, []);
            });
        }
    }

    return copiedNode;
};
