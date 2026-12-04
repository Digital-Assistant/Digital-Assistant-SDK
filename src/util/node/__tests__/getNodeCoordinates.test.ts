import { getNodeCoordinates } from '../getNodeCoordinates';

describe('getNodeCoordinates', () => {
    it('should get node coordinates', () => {
        const element = document.createElement('div');
        const coordinates = getNodeCoordinates(element, {
            scrollInfo: { scrollTop: 0, scrollLeft: 0 },
        });
        expect(coordinates).toBeDefined();
    });

    it('should return zeroed fallback when getBoundingClientRect throws', () => {
        const badEl = {
            getBoundingClientRect: () => {
                throw new Error('layout error');
            },
        };
        const coords = getNodeCoordinates(badEl, {});
        expect(coords).toEqual({
            top: 0,
            left: 0,
            width: 0,
            height: 0,
            actualPos: { top: 0, left: 0, width: 0, height: 0 },
        });
    });
});
