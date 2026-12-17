import { hasClass } from './hasClass';

/**
 * Checks if a DOM node has a specific key-value pair, based on a given check type.
 * This function is used to determine if a node matches certain criteria, such as having a specific tag,
 * class, attribute, or ID.
 *
 * @param node The DOM node to check.
 * @param key The key indicating the type of check to perform (e.g., 'tags', 'classes', 'attributes', 'ids').
 * @param objectValues An array of strings containing the values to check for.
 * @param checkType The type of check being performed (not directly used in this function, but passed for context).
 * @returns `true` if the node matches the criteria, `false` otherwise.
 */
export const checkNodeObjectKeyValue = (
    node: Element | HTMLElement | Node | null | undefined,
    key: string,
    objectValues: Array<string>,
    checkType: string,
) => {
    void checkType;
    const el = node as HTMLElement;
    let exists = false;
    switch (key.toLowerCase()) {
        case 'tags':
            // Check if the node's tag name is included in the provided list of tags.
            if (objectValues.includes(el?.tagName?.trim().toLowerCase())) {
                exists = true;
            }
            break;
        case 'classes':
            // Check if the node has any of the specified CSS classes.
            if (hasClass(el, objectValues)) {
                exists = true;
            }
            break;
        case 'attributes':
            // Check if the node has any of the specified attributes.
            attributeLoop: for (const attribute of objectValues) {
                if (el.hasAttribute(attribute)) {
                    exists = true;
                    break attributeLoop;
                }
            }
            break;
        case 'ids':
            // Check if the node's ID is included in the provided list of IDs.
            if (el.id && objectValues.includes(el.id.trim().toLowerCase())) {
                exists = true;
            }
            break;
        case 'classname': {
            // Support explicit key 'className'
            const classList: string[] = (el?.className || '')
                .toString()
                .split(/\s+/)
                .filter(Boolean);
            if (classList.length) {
                exists = objectValues.some((v) => classList.includes(v));
            }
            break;
        }
        case 'textcontent': {
            const text = (el?.textContent ?? '').toString();
            if (text && objectValues.includes(text)) {
                exists = true;
            }
            break;
        }
        default:
            // Treat unknown key as attribute name and compare value equality
            try {
                if (el && typeof el.getAttribute === 'function') {
                    const attrVal = el.getAttribute(key);
                    if (attrVal != null && objectValues.includes(attrVal)) {
                        exists = true;
                    }
                }
            } catch {
                // ignore
            }
    }
    return exists;
};
