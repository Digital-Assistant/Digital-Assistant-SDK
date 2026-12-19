/**
 * Removes the first occurrence of a specified value from an array.
 * This function modifies the array in place.
 *
 * @param array The array from which to remove the value.
 * @param value The value to be removed from the array.
 * @returns The modified array.
 */
export const removeFromArray = <T = unknown>(
    array: T[] | unknown,
    value: unknown,
): T[] => {
    try {
        // Check if the array contains the value before attempting to remove it.
        // Array-likes with `includes` and `splice` keep working, as before 0.16.
        const list = array as {
            includes?: (v: unknown) => boolean;
            splice?: (start: number, count: number) => unknown;
            indexOf?: (v: unknown) => number;
        } | null;
        if (
            typeof list?.includes === 'function' &&
            typeof list?.splice === 'function' &&
            typeof list?.indexOf === 'function' &&
            list.includes(value)
        ) {
            // Use `splice` to remove the element at the found index.
            const idx = list.indexOf(value);
            if (idx !== -1) {
                list.splice(idx, 1);
            }
        }
        return array as T[];
    } catch {
        return Array.isArray(array) ? array : [];
    }
};
