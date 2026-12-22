import { rankByPosition } from '../rankByPosition';
import * as ScreenSizeModule from '../../screen/getScreenSize';
import * as NodeCoordinatesModule from '../getNodeCoordinates';
import * as NodeLocatorModule from '../nodeLocator';

const makeRecordedNodeInfo = (
    pageX: number,
    pageY: number,
    pageWidth: number,
    pageHeight: number,
    options?: {
        vpX?: number;
        vpY?: number;
        vpWidth?: number;
        vpHeight?: number;
        width?: number;
        height?: number;
    },
) => ({
    nodePosition: {
        x: options?.vpX ?? pageX,
        y: options?.vpY ?? pageY,
        left: options?.vpX ?? pageX,
        top: options?.vpY ?? pageY,
        width: options?.width ?? 100,
        height: options?.height ?? 32,
    },
    nodePagePosition: {
        left: pageX,
        top: pageY,
    },
    screenSize: {
        page: { width: pageWidth, height: pageHeight },
        viewport: {
            width: options?.vpWidth ?? pageWidth,
            height: options?.vpHeight ?? 800,
        },
        screen: { width: 1920, height: 1080 },
    },
});

const stubElementRect = (
    el: HTMLElement,
    rect: { left: number; top: number; width?: number; height?: number },
): void => {
    const width = rect.width ?? 100;
    const height = rect.height ?? 32;
    jest.spyOn(el, 'getBoundingClientRect').mockReturnValue({
        x: rect.left,
        y: rect.top,
        left: rect.left,
        top: rect.top,
        width,
        height,
        right: rect.left + width,
        bottom: rect.top + height,
        toJSON: () => ({}),
    } as DOMRect);
};

describe('rankByPosition', () => {
    let getScreenSizeSpy: jest.SpyInstance;
    let getNodeCoordinatesSpy: jest.SpyInstance;
    let detectPositionModeSpy: jest.SpyInstance;
    let bodyRectSpy: jest.SpyInstance;

    const setScreen = (
        pageWidth: number,
        pageHeight: number,
        vpWidth = pageWidth,
        vpHeight = 800,
        bodyWidth = pageWidth,
    ) => {
        getScreenSizeSpy.mockReturnValue({
            page: { width: pageWidth, height: pageHeight },
            viewport: { width: vpWidth, height: vpHeight },
            screen: { width: 1920, height: 1080 },
            scrollInfo: { scrollTop: 0, scrollLeft: 0 },
        });
        bodyRectSpy.mockReturnValue({
            width: bodyWidth,
            height: pageHeight,
            top: 0,
            left: 0,
            right: bodyWidth,
            bottom: pageHeight,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        } as DOMRect);
    };

    beforeEach(() => {
        getScreenSizeSpy = jest.spyOn(ScreenSizeModule, 'getScreenSize');
        getNodeCoordinatesSpy = jest.spyOn(
            NodeCoordinatesModule,
            'getNodeCoordinates',
        );
        detectPositionModeSpy = jest
            .spyOn(NodeLocatorModule, 'detectPositionMode')
            .mockReturnValue('static');
        bodyRectSpy = jest.spyOn(document.body, 'getBoundingClientRect');
        setScreen(1280, 1200);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('never scales Y by screenSize.page.height when document height doubles', () => {
        setScreen(1280, 2400);
        const rows: HTMLElement[] = Array.from({ length: 20 }, (_, idx) => {
            const el = document.createElement('button');
            stubElementRect(el, { left: 40, top: (idx + 1) * 80 });
            return el;
        });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) => {
            const idx = rows.indexOf(el);
            return { left: 40, top: (idx + 1) * 80 };
        });

        // Recorded row 10 at y = 800 when page height was 1200 (now 2400)
        const recorded = {
            nodeInfo: makeRecordedNodeInfo(40, 800, 1280, 1200),
        };
        const result = rankByPosition(rows, recorded);

        expect(result.winner).toBe(rows[9]);
        expect(result.reason).toBe('same-width');
    });

    it('compares legacy screenSize.page.width apples-to-apples even when body has max-width', () => {
        // Page has body { max-width: 1024px } inside a 1920px viewport (bodyRectWidth=1024, page.width=1920)
        setScreen(1920, 1200, 1920, 800, 1024);
        const btn1 = document.createElement('button');
        const btn2 = document.createElement('button');
        stubElementRect(btn1, { left: 500, top: 200 });
        stubElementRect(btn2, { left: 700, top: 200 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) =>
            el === btn1 ? { left: 500, top: 200 } : { left: 700, top: 200 },
        );

        // Legacy recording without locator.geometry.bodyRectWidth -> must compare 1920 vs 1920, NOT 1920 vs 1024
        const legacyRecorded = {
            nodeInfo: makeRecordedNodeInfo(500, 200, 1920, 1200),
        };
        const result = rankByPosition([btn1, btn2], legacyRecorded);

        expect(result.winner).toBe(btn1);
        expect(result.reason).toBe('same-width');
    });

    it('compares fixed/sticky elements in viewport coordinates immune to scrollTop and requires consensus on viewport resize', () => {
        setScreen(1280, 2400, 1280, 800);
        const fixedA = document.createElement('button');
        const fixedB = document.createElement('button');
        const midPage = document.createElement('button');
        stubElementRect(fixedA, { left: 20, top: 12 });
        stubElementRect(fixedB, { left: 200, top: 12 });
        stubElementRect(midPage, { left: 20, top: 812 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) =>
            el === midPage
                ? { left: 20, top: 812 }
                : el === fixedB
                  ? { left: 200, top: 12 }
                  : { left: 20, top: 12 },
        );
        detectPositionModeSpy.mockImplementation((el: Element) =>
            el === midPage ? 'static' : 'fixed',
        );

        // Same viewport size, recorded while scrolled to scrollY = 800 -> vpY = 12
        const recorded = {
            nodeInfo: makeRecordedNodeInfo(20, 812, 1280, 2400, {
                vpX: 20,
                vpY: 12,
                vpWidth: 1280,
                vpHeight: 800,
            }),
        };
        const result = rankByPosition([fixedA, fixedB, midPage], recorded, {
            geometry: { positionMode: 'fixed' },
        });
        expect(result.winner).toBe(fixedA);
        expect(result.reason).toBe('fixed-viewport');

        // Viewport resized from 1920x1080 -> 1280x720 with closely spaced fixed sidebar buttons:
        // top-left unscaled vs proportional vs bottom-right disagree -> Option A stops safely
        setScreen(1280, 1200, 1280, 720);
        const nav1 = document.createElement('button');
        const nav2 = document.createElement('button');
        const nav3 = document.createElement('button');
        stubElementRect(nav1, { left: 180, top: 16 });
        stubElementRect(nav2, { left: 270, top: 16 });
        stubElementRect(nav3, { left: 360, top: 16 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) => ({
            left: el.getBoundingClientRect().left,
            top: 16,
        }));
        detectPositionModeSpy.mockReturnValue('fixed');

        const recordedNav2 = {
            nodeInfo: makeRecordedNodeInfo(270, 16, 1920, 1080, {
                vpX: 270,
                vpY: 16,
                vpWidth: 1920,
                vpHeight: 1080,
            }),
        };
        const resizedResult = rankByPosition([nav1, nav2, nav3], recordedNav2, {
            geometry: { positionMode: 'fixed' },
        });
        expect(resizedResult.winner).toBeNull();
        expect(resizedResult.reason).toBe('ambiguous-layout-disagreement');
    });

    it('stops with null under Option A when 3-layout hypotheses disagree on width change (1920 -> 1280)', () => {
        setScreen(1280, 800);
        const cols: HTMLElement[] = Array.from({ length: 12 }, (_, idx) => {
            const el = document.createElement('button');
            stubElementRect(el, {
                left: idx * (1280 / 12),
                top: 200,
                width: 1280 / 12,
            });
            return el;
        });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) => {
            const idx = cols.indexOf(el);
            return { left: idx * (1280 / 12), top: 200 };
        });

        const recordedCol8 = {
            nodeInfo: makeRecordedNodeInfo(7 * (1920 / 12), 200, 1920, 800, {
                width: 1920 / 12,
            }),
        };

        const result = rankByPosition(cols, recordedCol8);
        expect(result.winner).toBeNull();
        expect(result.reason).toBe('ambiguous-layout-disagreement');
    });

    it('detects legacy 77% squeeze via element width hint without falsely triggering on heterogeneous candidate widths', () => {
        setScreen(1920, 800);
        const cols: HTMLElement[] = Array.from({ length: 12 }, (_, idx) => {
            const el = document.createElement('button');
            stubElementRect(el, { left: idx * 160, top: 200, width: 160 });
            return el;
        });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) => {
            const idx = cols.indexOf(el);
            return { left: idx * 160, top: 200 };
        });

        // Recorded squeezed to 77% (123px wide, col 8 at x = 861) while page.width stayed 1920
        const squeezedCol8 = {
            nodeInfo: makeRecordedNodeInfo(861, 200, 1920, 800, { width: 123 }),
        };
        const squeezeResult = rankByPosition(cols, squeezedCol8);
        expect(squeezeResult.winner).toBeNull();
        expect(squeezeResult.reason).toBe('ambiguous-layout-disagreement');

        // Heterogeneous widths on unchanged page (sidebar 80px + main 240px):
        // sidebar button matches recorded 80px width, so squeeze must NOT falsely trigger
        const sidebarBtn = document.createElement('button');
        const mainBtn = document.createElement('button');
        stubElementRect(sidebarBtn, { left: 20, top: 200, width: 80 });
        stubElementRect(mainBtn, { left: 400, top: 200, width: 240 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) =>
            el === sidebarBtn
                ? { left: 20, top: 200 }
                : { left: 400, top: 200 },
        );
        const recordedSidebar = {
            nodeInfo: makeRecordedNodeInfo(20, 200, 1920, 800, { width: 80 }),
        };
        const heteroResult = rankByPosition(
            [sidebarBtn, mainBtn],
            recordedSidebar,
        );
        expect(heteroResult.winner).toBe(sidebarBtn);
        expect(heteroResult.reason).toBe('same-width');
    });

    it('accepts a clear 3-layout consensus winner across width change when all models agree', () => {
        setScreen(1280, 1000);
        const row1 = document.createElement('button');
        const row2 = document.createElement('button');
        stubElementRect(row1, { left: 100, top: 100 });
        stubElementRect(row2, { left: 100, top: 500 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) =>
            el === row1 ? { left: 100, top: 100 } : { left: 100, top: 500 },
        );

        const recordedRow2 = {
            nodeInfo: makeRecordedNodeInfo(100, 500, 1920, 1000),
        };
        const result = rankByPosition([row1, row2], recordedRow2);

        expect(result.winner).toBe(row2);
        expect(result.reason).toBe('layout-consensus');
    });

    it('stops with ambiguous-margin when winner is not clearly closer than runner-up', () => {
        setScreen(1280, 1200);
        const row9 = document.createElement('button');
        const row11 = document.createElement('button');
        stubElementRect(row9, { left: 40, top: 360 });
        stubElementRect(row11, { left: 40, top: 440 });
        getNodeCoordinatesSpy.mockImplementation((el: HTMLElement) =>
            el === row9 ? { left: 40, top: 360 } : { left: 40, top: 440 },
        );

        const recordedRow10 = {
            nodeInfo: makeRecordedNodeInfo(40, 400, 1280, 1200),
        };
        const result = rankByPosition([row9, row11], recordedRow10);

        expect(result.winner).toBeNull();
        expect(result.reason).toBe('ambiguous-margin');
    });

    it('handles missing or NaN coordinates safely without picking candidate 0 arbitrarily', () => {
        const a = document.createElement('button');
        const b = document.createElement('button');

        expect(rankByPosition([], { nodeInfo: {} }).reason).toBe('empty');
        expect(rankByPosition([a], { nodeInfo: {} })).toEqual({
            winner: a,
            reason: 'single',
        });
        expect(rankByPosition([a, b], {})).toEqual({
            winner: null,
            reason: 'missing-position',
        });
        expect(
            rankByPosition([a, b], {
                nodeInfo: { nodePosition: { x: Number.NaN, y: undefined } },
            }),
        ).toEqual({
            winner: null,
            reason: 'missing-position',
        });
    });
});
