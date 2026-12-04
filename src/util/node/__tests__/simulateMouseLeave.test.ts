import { simulateMouseLeave } from '../simulateMouseLeave';

describe('simulateMouseLeave', () => {
    it('should simulate mouse leave', () => {
        const element = document.createElement('div');
        simulateMouseLeave(element);
    });

    it('should not throw when node is null or dispatchEvent throws', () => {
        expect(() => simulateMouseLeave(null)).not.toThrow();
        const badNode = {
            dispatchEvent: () => {
                throw new Error('dispatch failed');
            },
        };
        expect(() => simulateMouseLeave(badNode)).not.toThrow();
    });
});
