/**
 * Checks if an element exists in an array.
 *
 * @param elem The element to search for within the array.
 * @param array The array to search within.
 * @returns `true` if the element is found in the array, otherwise `false`.
 */
export const inArray = (
    elem: unknown,
    array: readonly unknown[] | unknown,
): boolean => {
    try {
        // Prefer the native `includes` method if available for simplicity and readability.
        // Kept for strings and other values with `includes`, as before 0.16.
        const withIncludes = array as { includes?: unknown } | null | undefined;
        if (typeof withIncludes?.includes === 'function') {
            return (
                withIncludes as { includes: (value: unknown) => boolean }
            ).includes(elem);
        }

        const arrayLike = array as ArrayLike<unknown> | null | undefined;
        // Fallback for environments without `Array.prototype.includes`.
        // This also handles cases where `array` might be null or undefined.
        for (let i = 0, length = arrayLike?.length ?? 0; i < length; i++) {
            if (arrayLike && arrayLike[i] === elem) {
                return true;
            }
        }

        // If the element is not found, return false.
        return false;
    } catch {
        return false;
    }
};
