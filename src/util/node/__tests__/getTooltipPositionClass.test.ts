import { getTooltipPositionClass } from '../getTooltipPositionClass';

const setViewport = (width: number, height: number) => {
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: width,
    });
    Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: height,
    });
};

const mockRect = (
    element: HTMLElement,
    rect: Partial<DOMRect> & { width: number; height: number },
) => {
    const fullRect = {
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
        ...rect,
    } as DOMRect;
    (
        element as unknown as { getBoundingClientRect: () => DOMRect }
    ).getBoundingClientRect = jest.fn(() => fullRect);
};

const createTarget = (
    rect: Partial<DOMRect> & { width: number; height: number },
) => {
    const target = document.createElement('div');
    mockRect(target, rect);
    return target;
};

const createTooltip = (width: number, height: number) => {
    const tooltip = document.createElement('div');
    mockRect(tooltip, { width, height });
    return tooltip;
};

describe('getTooltipPositionClass', () => {
    const originalInnerWidth = window.innerWidth;
    const originalInnerHeight = window.innerHeight;

    afterEach(() => {
        setViewport(originalInnerWidth, originalInnerHeight);
        jest.restoreAllMocks();
    });

    it('does not place a tall tooltip at the top when there is no room above', () => {
        setViewport(1024, 768);
        const target = createTarget({
            top: 10,
            bottom: 40,
            left: 100,
            right: 300,
            width: 200,
            height: 30,
        });
        const tooltip = createTooltip(300, 300);

        const { finalCssClass, availablePositions } = getTooltipPositionClass(
            target,
            tooltip,
        );

        expect(availablePositions).not.toContain('top');
        expect(finalCssClass.startsWith('bottom')).toBe(true);
    });

    it('places the tooltip below a top-left element instead of to the side', () => {
        setViewport(1920, 1080);
        const target = createTarget({
            top: 8,
            bottom: 38,
            left: 8,
            right: 58,
            width: 50,
            height: 30,
        });
        const tooltip = createTooltip(300, 200);

        const { finalCssClass, availablePositions } = getTooltipPositionClass(
            target,
            tooltip,
        );

        expect(availablePositions).not.toContain('top');
        expect(finalCssClass.startsWith('bottom')).toBe(true);
    });

    it('chooses top when there is plenty of room above', () => {
        setViewport(1024, 768);
        const target = createTarget({
            top: 400,
            bottom: 430,
            left: 400,
            right: 600,
            width: 200,
            height: 30,
        });
        const tooltip = createTooltip(200, 150);

        const { finalCssClass } = getTooltipPositionClass(target, tooltip);

        expect(finalCssClass).toBe('top');
    });

    it('computes the right gap without double-counting the target width', () => {
        setViewport(1024, 768);
        const target = createTarget({
            top: 300,
            bottom: 340,
            left: 500,
            right: 700,
            width: 200,
            height: 40,
        });
        const tooltip = createTooltip(100, 100);

        const { availablePositions } = getTooltipPositionClass(target, tooltip);

        expect(availablePositions).toContain('right');
    });

    it('honours the requested position when it fits', () => {
        setViewport(1024, 768);
        const target = createTarget({
            top: 300,
            bottom: 340,
            left: 400,
            right: 600,
            width: 200,
            height: 40,
        });
        const tooltip = createTooltip(100, 100);

        const { finalCssClass } = getTooltipPositionClass(
            target,
            tooltip,
            'left',
        );

        expect(finalCssClass.startsWith('left')).toBe(true);
    });

    it('does not turn the tooltip into a clipping box (keeps the arrow visible)', () => {
        setViewport(1024, 300);
        const target = createTarget({
            top: 100,
            bottom: 140,
            left: 400,
            right: 600,
            width: 200,
            height: 40,
        });
        const tooltip = createTooltip(200, 100);

        getTooltipPositionClass(target, tooltip);

        expect(tooltip.style.overflowY).toBe('');
        expect(tooltip.style.overflowX).toBe('');
        expect(tooltip.style.maxHeight).toBe('');
        expect(tooltip.style.maxWidth).toBe('300px');
    });

    it('falls back to the largest gap when nothing fits', () => {
        setViewport(1024, 768);
        const target = createTarget({
            top: 100,
            bottom: 760,
            left: 500,
            right: 520,
            width: 20,
            height: 660,
        });
        const tooltip = createTooltip(1000, 1000);

        const { finalCssClass, availablePositions } = getTooltipPositionClass(
            target,
            tooltip,
        );

        expect(availablePositions).toHaveLength(0);
        expect(typeof finalCssClass).toBe('string');
    });
});
