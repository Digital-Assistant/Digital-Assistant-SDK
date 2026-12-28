import { addClickToNode } from './addClickToNode';
import { isClickableNode } from '../node/isClickableNode';
import { collectElementsForRecording } from '../node/traverseRoots';

/**
 * Attaches click events to relevant elements within the document body,
 * traversing open Shadow DOM roots and same-origin iframes while skipping
 * `#udan-react-root` and excluded subtrees.
 */
export const addBodyEvents = async () => {
    const els = collectElementsForRecording(document.body);
    const len = els.length;

    for (let i = 0; i < len; i++) {
        try {
            if (els[i] && isClickableNode(els[i] as HTMLElement)) {
                addClickToNode(els[i] as HTMLElement);
            }
        } catch (e) {
            // Catch and ignore any errors that occur during event attachment for a specific element.
        }
    }
};
