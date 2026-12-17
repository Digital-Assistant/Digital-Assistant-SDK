// This module is responsible for tracking click events by monkey-patching the `addEventListener` method on various DOM prototypes.
// It ensures that global tracking arrays are available in browser-like environments.

// Safely initialize global tracking arrays for click objects, but only in browser-like environments.
if (typeof window !== 'undefined') {
    window.UDAClickObjects = window.UDAClickObjects || [];
    window.UDARemovedClickObjects = window.UDARemovedClickObjects || [];
}

// Import the AddToClickObjectModule as a module object.
// This allows Jest spies on the export to reliably intercept calls for testing purposes.
import * as AddToClickObjectModule from './addToClickObject';

// Use unique symbols for keys to avoid property collisions on the object's prototype.
const WRAPPED_FLAG: symbol = Symbol.for('__udaAddEventListenerWrapped');
const ORIGINAL_KEY: symbol = Symbol.for('__udaOriginalAddEventListener');

type EventListenerFn = (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
) => void;

type WrappablePrototype = {
    addEventListener?: EventListenerFn;
    [key: symbol]: unknown;
};

/**
 * Wraps the `addEventListener` method on a given prototype to intercept 'click' events.
 * @param proto The prototype to wrap (e.g., Element.prototype).
 */
function wrapPrototype(proto: WrappablePrototype | null | undefined) {
    try {
        // Do nothing if the prototype is not valid.
        if (!proto) return;
        // Check if the prototype has already been wrapped to prevent wrapping it multiple times.
        if (Object.prototype.hasOwnProperty.call(proto, WRAPPED_FLAG)) return;
        const original = proto.addEventListener;
        // Ensure that `addEventListener` is a function before proceeding.
        if (typeof original !== 'function') return;

        try {
            // Store the original `addEventListener` method using a symbol key.
            Object.defineProperty(proto, ORIGINAL_KEY, {
                value: original,
                configurable: true,
                writable: false,
                enumerable: false,
            });
            // Set a flag to indicate that this prototype has been wrapped.
            Object.defineProperty(proto, WRAPPED_FLAG, {
                value: true,
                configurable: true,
                writable: false,
                enumerable: false,
            });
        } catch {
            // Fallback for environments where Object.defineProperty might fail.
            proto[ORIGINAL_KEY] = original;
            proto[WRAPPED_FLAG] = true;
        }

        // Replace `addEventListener` with a wrapped version.
        proto.addEventListener = function (
            this: EventTarget,
            type: string,
            listener: EventListenerOrEventListenerObject | null,
            options?: boolean | AddEventListenerOptions,
        ) {
            // If the event type is 'click', add the element to the click tracking object.
            if (type === 'click') {
                try {
                    AddToClickObjectModule.AddToClickObjects(this);
                } catch {
                    // Never block the host app's event listener registration.
                }
            }
            // Call the original `addEventListener` method.
            const orig =
                (proto[ORIGINAL_KEY] as EventListenerFn | undefined) ||
                original;
            return orig.call(this, type, listener, options);
        };
    } catch {
        // Ignore prototypes that cannot be wrapped.
    }
}

function getTargetPrototypes(): Array<WrappablePrototype | null> {
    return [
        typeof EventTarget !== 'undefined'
            ? (EventTarget.prototype as unknown as WrappablePrototype)
            : null,
        typeof Node !== 'undefined'
            ? (Node.prototype as unknown as WrappablePrototype)
            : null,
        typeof Element !== 'undefined'
            ? (Element.prototype as unknown as WrappablePrototype)
            : null,
        typeof Document !== 'undefined'
            ? (Document.prototype as unknown as WrappablePrototype)
            : null,
        typeof Window !== 'undefined'
            ? (Window.prototype as unknown as WrappablePrototype)
            : null,
    ];
}

/**
 * Initializes click tracking by wrapping the `addEventListener` method on common DOM prototypes.
 */
export const initializeClickTracking = () => {
    try {
        for (const proto of getTargetPrototypes()) {
            wrapPrototype(proto);
        }
    } catch {
        // Ignore initialization errors in restricted environments.
    }
};

/**
 * Resets click tracking by restoring the original `addEventListener` method.
 * This is an optional helper function, mainly for use in tests or for manual resets.
 */
export const resetClickTracking = () => {
    try {
        for (const Proto of getTargetPrototypes()) {
            if (!Proto) continue;
            // Check if the prototype was wrapped before trying to restore it.
            const original = Proto[ORIGINAL_KEY] as EventListenerFn | undefined;
            if (Proto[WRAPPED_FLAG] && original) {
                Proto.addEventListener = original;
                try {
                    // Clean up the properties added during wrapping.
                    delete Proto[ORIGINAL_KEY];
                    delete Proto[WRAPPED_FLAG];
                } catch {
                    // Ignore errors during cleanup, as they are not critical.
                }
            }
        }
    } catch {
        // Ignore reset errors in restricted environments.
    }
};
