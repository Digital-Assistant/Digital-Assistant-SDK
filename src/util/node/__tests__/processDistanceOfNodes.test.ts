import { processDistanceOfNodes } from '../processDistanceOfNodes';
import * as RankByPositionModule from '../rankByPosition';

describe('processDistanceOfNodes', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('returns false when selectedNode lacks nodeInfo or fewer than 2 candidates are supplied', () => {
        const div1 = document.createElement('div');
        const div2 = document.createElement('div');

        expect(processDistanceOfNodes([div1, div2], div1)).toBe(false);
        expect(processDistanceOfNodes([div1], { nodeInfo: {} })).toBe(false);
        expect(processDistanceOfNodes([], { nodeInfo: {} })).toBe(false);
        expect(processDistanceOfNodes([div1, div2], null)).toBe(false);
    });

    it('delegates directly to rankByPosition without single-axis offset short-circuiting', () => {
        const row1 = document.createElement('button');
        const row2 = document.createElement('button');
        const row3 = document.createElement('button');
        const rankSpy = jest
            .spyOn(RankByPositionModule, 'rankByPosition')
            .mockReturnValue({ winner: row3, reason: 'same-width' });

        const selectedRef = {
            nodeInfo: { nodePagePosition: { left: 40, top: 240 } },
            offset: { x: 40, y: 240 },
        };
        const locator = {
            version: 2,
            geometry: { positionMode: 'static' as const },
        };

        const result = processDistanceOfNodes(
            [row1, row2, row3],
            selectedRef,
            locator,
        );

        expect(rankSpy).toHaveBeenCalledWith(
            [row1, row2, row3],
            selectedRef,
            locator,
        );
        expect(result).toBe(row3);
    });

    it('returns false when rankByPosition stops as ambiguous', () => {
        const a = document.createElement('button');
        const b = document.createElement('button');
        jest.spyOn(RankByPositionModule, 'rankByPosition').mockReturnValue({
            winner: null,
            reason: 'ambiguous-layout-disagreement',
        });

        expect(processDistanceOfNodes([a, b], { nodeInfo: {} })).toBe(false);
    });
});
