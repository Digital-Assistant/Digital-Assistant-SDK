import { removeFromArray } from '../removeFromArray';

describe('removeFromArray', () => {
    it('should remove an element from the middle of the array', () => {
        const arr = [1, 2, 3];
        const newArr = removeFromArray(arr, 2);
        expect(newArr).toEqual([1, 3]);
    });

    it('should not modify the array if the element is not found', () => {
        const arr = [1, 2, 3];
        const newArr = removeFromArray(arr, 4);
        expect(newArr).toEqual([1, 2, 3]);
    });

    it('should remove the first element', () => {
        const arr = [1, 2, 3];
        const newArr = removeFromArray(arr, 1);
        expect(newArr).toEqual([2, 3]);
    });

    it('should remove the last element', () => {
        const arr = [1, 2, 3];
        const newArr = removeFromArray(arr, 3);
        expect(newArr).toEqual([1, 2]);
    });

    it('should return an empty array if the original array is empty', () => {
        const arr: any[] = [];
        const newArr = removeFromArray(arr, 1);
        expect(newArr).toEqual([]);
    });

    it('should remove the only element in the array', () => {
        const arr = [1];
        const newArr = removeFromArray(arr, 1);
        expect(newArr).toEqual([]);
    });

    it('should handle frozen arrays and null inputs without throwing', () => {
        const frozen = Object.freeze([1, 2, 3]);
        expect(removeFromArray(frozen, 2)).toBe(frozen);
        expect(removeFromArray(null, 1)).toBeNull();
    });

    it('should remove from array-likes that have includes, indexOf and splice', () => {
        const items = [1, 2, 3];
        const arrayLike = {
            includes: (v: unknown) => items.includes(v as number),
            indexOf: (v: unknown) => items.indexOf(v as number),
            splice: (s: number, c: number) => items.splice(s, c),
        };
        removeFromArray(arrayLike, 2);
        expect(items).toEqual([1, 3]);
    });

    it('should not splice when indexOf is missing or returns -1', () => {
        const splice = jest.fn();
        const withoutIndexOf = {
            includes: () => true,
            splice,
        };
        removeFromArray(withoutIndexOf, 1);
        expect(splice).not.toHaveBeenCalled();

        const notFound = {
            includes: () => true,
            indexOf: () => -1,
            splice,
        };
        removeFromArray(notFound, 1);
        expect(splice).not.toHaveBeenCalled();
    });
});
