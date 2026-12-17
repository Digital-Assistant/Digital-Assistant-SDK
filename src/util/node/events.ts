// This module provides a set of utility functions for DOM event handling.
// These functions simplify adding, removing, and triggering custom events on the `document` object.

/**
 * Attaches an event listener to the document.
 * @param eventType The type of event to listen for (e.g., 'click').
 * @param listener The function to be called when the event is triggered.
 */
export const on = <TEvent extends Event = CustomEvent>(
    eventType: string,
    listener: (event: TEvent) => void,
) => {
    try {
        if (
            typeof document === 'undefined' ||
            typeof document.addEventListener !== 'function'
        ) {
            return;
        }
        document.addEventListener(eventType, listener as EventListener);
    } catch (err) {
        console.error(`Error attaching listener for ${eventType}:`, err);
    }
};

/**
 * Removes an event listener from the document.
 * @param eventType The type of event to remove the listener for.
 * @param listener The listener function to be removed.
 */
export const off = <TEvent extends Event = CustomEvent>(
    eventType: string,
    listener: (event: TEvent) => void,
) => {
    try {
        if (
            typeof document === 'undefined' ||
            typeof document.removeEventListener !== 'function'
        ) {
            return;
        }
        document.removeEventListener(eventType, listener as EventListener);
    } catch (err) {
        console.error(`Error removing listener for ${eventType}:`, err);
    }
};

/**
 * Attaches an event listener that will be executed only once.
 * After the listener is called, it is automatically removed.
 * @param eventType The type of event to listen for.
 * @param listener The function to be called once when the event is triggered.
 */
export const once = <TEvent extends Event = CustomEvent>(
    eventType: string,
    listener: (event: TEvent) => void,
) => {
    try {
        // Define a handler that will be removed after execution.
        const handleEventOnce = (event: TEvent) => {
            try {
                // Call the original listener.
                if (typeof listener === 'function') {
                    listener(event);
                }
            } catch (err) {
                console.error(
                    `Error executing once listener for ${eventType}:`,
                    err,
                );
            } finally {
                // Remove the event listener so it doesn't fire again.
                off(eventType, handleEventOnce);
            }
        };
        // Attach the single-use event handler.
        on(eventType, handleEventOnce);
    } catch (err) {
        console.error(`Error attaching once listener for ${eventType}:`, err);
    }
};

/**
 * Triggers a custom event on the document.
 * @param eventType The name of the custom event to trigger.
 * @param data The data to be passed with the event.
 */
export const trigger = <T = unknown>(
    eventType: string,
    data?: CustomEventInit<T> | Record<string, unknown>,
) => {
    try {
        if (
            typeof document === 'undefined' ||
            typeof CustomEvent === 'undefined' ||
            typeof document.dispatchEvent !== 'function'
        ) {
            return;
        }
        // Create a new CustomEvent with the specified type and data.
        const event = new CustomEvent<T>(
            eventType,
            data as CustomEventInit<T> | undefined,
        );
        // Dispatch the event on the document.
        document.dispatchEvent(event);
    } catch (err) {
        console.error(`Error triggering event ${eventType}:`, err);
    }
};
