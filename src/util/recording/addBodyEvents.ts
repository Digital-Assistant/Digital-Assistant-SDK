import { addClickToNode } from './addClickToNode';
import { isClickableNode } from '../node/isClickableNode';

/**
 * Attaches click events to relevant elements within the document body.
 * This function iterates through all descendant elements of the `document.body`
 * and, for each element determined to be clickable, attaches a click event listener.
 */
export const addBodyEvents = async () => {
    // Select all descendant elements of the document body.
    const els = document.body.querySelectorAll('*');
    const len = els?.length;
    let i = 0;

    // Iterate through each selected element.
    for (; i < len; i++) {
        try {
            // Check if the current element is considered clickable based on predefined criteria.
            if (els[i] && isClickableNode(els[i] as HTMLElement)) {
                // If clickable, attach a click event listener to it.
                addClickToNode(els[i] as HTMLElement);
            }
        } catch (e) {
            // Catch and ignore any errors that occur during event attachment for a specific element.
        }
    }
};
