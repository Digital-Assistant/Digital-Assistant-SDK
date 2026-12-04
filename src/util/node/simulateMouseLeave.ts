// This module provides a function to simulate a 'mouseout' event on a DOM element.

import { UDAConsoleLogger } from '../error';

/**
 * Simulates a 'mouseout' (mouse leave) event on a given DOM element.
 * This function creates and dispatches a `MouseEvent` to trigger any `mouseout` event listeners
 * attached to the node.
 *
 * @param node The DOM element on which to simulate the mouse leave event.
 */
export const simulateMouseLeave = (node: any) => {
    try {
        if (!node || typeof node.dispatchEvent !== 'function') return;

        // Create a new 'mouseout' event.
        const event = new MouseEvent('mouseout', {
            view: typeof window !== 'undefined' ? window : undefined,
            bubbles: true,
            cancelable: true,
        });

        // Dispatch the event on the node and check if `preventDefault` was called by any handler.
        const canceled = !node.dispatchEvent(event);

        // Log whether the event was canceled or not.
        if (canceled) {
            // A handler called `preventDefault`.
            UDAConsoleLogger.info('mouseleave cancelled');
        } else {
            // None of the handlers called `preventDefault`.
            UDAConsoleLogger.info('mouseleave not cancelled');
        }
    } catch {
        // Swallow any errors to ensure resilience in both production and test environments.
    }
};
