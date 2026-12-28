import { checkNodeValues } from './checkNodeValues';
import { isExcludedPlaybackElement } from './isRendered';

const hasUdaIgnoreChildrenAncestor = (element: Element): boolean => {
    let current: Element | null = element;
    const visited = new Set<Element>();
    while (current && !visited.has(current)) {
        visited.add(current);
        if (
            typeof current.closest === 'function' &&
            current.closest('[udaIgnoreChildren]')
        ) {
            return true;
        }
        const root: Node | null =
            typeof current.getRootNode === 'function'
                ? current.getRootNode()
                : null;
        if (root && root.nodeType === 11 && 'host' in root) {
            const host = (root as ShadowRoot).host as
                | Element
                | null
                | undefined;
            current = host && host.nodeType === 1 ? host : null;
            continue;
        }
        break;
    }
    return false;
};

/**
 * Determines if an HTML element should be considered "clickable" based on a set of rules.
 * This function checks CSS properties, special attributes, and global configurations to decide
 * whether an element should be treated as interactive.
 *
 * @param element The HTML element to check.
 * @returns `true` if the element is considered clickable, `false` otherwise.
 */
export const isClickableNode = (element: HTMLElement) => {
    if (!element) return false;

    // Ignore elements within the UDA panel (including its open ShadowRoot), .uda_exclude, [inert], and self [udaIgnoreClick].
    if (isExcludedPlaybackElement(element)) {
        return false;
    }

    // If the element is a child of an element with `udaIgnoreChildren` (including across ShadowRoot), it's not clickable.
    if (hasUdaIgnoreChildrenAncestor(element)) {
        return false;
    }

    // An element is considered clickable if its cursor style is 'pointer'.
    const view =
        element.ownerDocument?.defaultView ??
        (typeof window !== 'undefined' ? window : null);
    let cursor = '';
    if (view && typeof view.getComputedStyle === 'function') {
        try {
            cursor = view.getComputedStyle(element).cursor;
        } catch {
            cursor = '';
        }
    }
    let isAllowedElement: boolean = cursor == 'pointer';

    // If the element is explicitly included in a list of special nodes, it's considered clickable.
    if (checkNodeValues(element, 'include')) {
        isAllowedElement = true;
    }

    // If not already considered clickable, check if the element is in the global `UDAClickObjects` array.
    if (!isAllowedElement) {
        clickObjectLoop: for (
            let i = 0;
            i < window.UDAClickObjects?.length;
            i++
        ) {
            if (element.isSameNode(window.UDAClickObjects[i].element)) {
                isAllowedElement = true;
                break clickObjectLoop;
            }
        }
    }

    // If the element is configured to ignore its children, mark it as clickable and add the attribute.
    if (checkNodeValues(element, 'ignoreChildren')) {
        if (!element.hasAttribute('udaIgnoreChildren')) {
            element.setAttribute('udaIgnoreChildren', String(true));
            isAllowedElement = true;
        }
    }

    // If clicks on this node should be ignored, mark it as not clickable and add the attribute.
    if (checkNodeValues(element, 'ignoreClicksOnNodes')) {
        if (!element.hasAttribute('udaIgnoreClick')) {
            element.setAttribute('udaIgnoreClick', String(true));
            isAllowedElement = false;
        }
    }

    // If the element is explicitly excluded, it's not clickable.
    if (isAllowedElement && checkNodeValues(element, 'exclude')) {
        isAllowedElement = false;
    }

    return isAllowedElement;
};
