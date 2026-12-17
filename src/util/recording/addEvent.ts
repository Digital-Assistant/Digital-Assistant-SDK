import { recordUserClick } from './recordUserClick';

/**
 * Attaches an event listener to a given DOM node.
 * If a callback function is provided, it will be used as the event handler.
 * Otherwise, a default handler that records user clicks will be attached.
 *
 * @param node The DOM node to which the event listener will be added.
 * @param eventType The type of event to listen for (e.g., 'click', 'mouseover').
 * @param callback An optional function to serve as the event handler. If null, a default click recorder is used.
 */
export const addEvent = (
    node:
        | EventTarget
        | Pick<EventTarget, 'addEventListener'>
        | null
        | undefined,
    eventType: string,
    callback:
        | EventListenerOrEventListenerObject
        | ((...args: never[]) => unknown)
        | null = null,
) => {
    const target = node as EventTarget;
    if (callback !== null) {
        // If a custom callback is provided, attach it to the node.
        target.addEventListener(
            eventType,
            callback as EventListenerOrEventListenerObject,
            { once: false },
        );
    } else {
        // If no custom callback, attach a default handler to record user clicks.
        target.addEventListener(
            eventType,
            async function (event: Event) {
                await recordUserClick(target, event);
            },
            { once: false },
        );
    }
};
