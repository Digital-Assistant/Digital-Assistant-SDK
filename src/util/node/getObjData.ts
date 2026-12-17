import type { RecordedObjectData } from '../../models/RecordedObjectData';

export type ObjectDataInput =
    | string
    | RecordedObjectData
    | Record<string, unknown>
    | null
    | undefined;

/**
 * Parses a JSON string or normalizes an already-parsed object into a tolerant-reader
 * `RecordedObjectData`. Plain objects are guaranteed to carry a `meta` object; invalid
 * JSON, empty strings, or nullish inputs safely fall back to `{}`.
 *
 * @param obj The JSON string or object representing recorded node metadata.
 * @returns The normalized `RecordedObjectData` object (or `{}` on invalid input).
 */
export const getObjData = (obj: ObjectDataInput): RecordedObjectData => {
    try {
        if (typeof obj !== 'string') {
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                const existing = obj as RecordedObjectData;
                return {
                    ...existing,
                    meta:
                        existing.meta &&
                        typeof existing.meta === 'object' &&
                        !Array.isArray(existing.meta)
                            ? { ...existing.meta }
                            : {},
                };
            }
            return {};
        }

        const parsed: unknown = JSON.parse(obj);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as RecordedObjectData;
            if (record.meta === undefined) {
                record.meta = {};
            }
            return record;
        }
        return parsed as RecordedObjectData;
    } catch {
        return {};
    }
};
