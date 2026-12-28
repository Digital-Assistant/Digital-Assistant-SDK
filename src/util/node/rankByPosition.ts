import type {
    RecordedNodeLocator,
    SerializedDomNode,
} from '../../models/RecordedObjectData';
import { UDAConsoleLogger } from '../error/error-log';
import { getScreenSize } from '../screen/getScreenSize';
import { getNodeCoordinates } from './getNodeCoordinates';
import { detectPositionMode } from './nodeLocator';
import { getTopLevelViewportRect } from './traverseRoots';

/**
 * Option A ambiguity margin: the closest candidate must be at most half the
 * distance of the runner-up to be accepted as a clear winner.
 */
export const AMBIGUITY_MARGIN_RATIO = 0.5;

const PAGE_WIDTH_CHANGE_THRESHOLD = 0.03;
const ELEMENT_WIDTH_SQUEEZE_THRESHOLD = 0.12;

export type PositionRankingReason =
    | 'single'
    | 'fixed-viewport'
    | 'same-width'
    | 'layout-consensus'
    | 'fallback-unscaled'
    | 'ambiguous-layout-disagreement'
    | 'ambiguous-margin'
    | 'missing-position'
    | 'empty';

export interface RankByPositionResult {
    winner: HTMLElement | null;
    reason: PositionRankingReason;
}

interface CandidateGeometry {
    element: HTMLElement;
    pageX: number;
    pageY: number;
    vpX: number;
    vpY: number;
    width: number;
    positionMode: 'fixed' | 'sticky' | 'static';
}

interface HypothesisRanking {
    bestElement: HTMLElement;
    bestDistance: number;
    runnerUpDistance: number;
}

interface RawNodeInfo {
    nodePosition?: {
        x?: unknown;
        y?: unknown;
        left?: unknown;
        top?: unknown;
        width?: unknown;
        height?: unknown;
    };
    nodePagePosition?: {
        left?: unknown;
        top?: unknown;
    };
    screenSize?: {
        page?: { width?: unknown; height?: unknown };
        viewport?: { width?: unknown; height?: unknown };
        screen?: { width?: unknown; height?: unknown };
    };
}

interface ScreenSizeSnapshot {
    page?: { width?: unknown; height?: unknown };
    viewport?: { width?: unknown; height?: unknown };
    screen?: { width?: unknown; height?: unknown };
    scrollInfo?: { scrollTop?: number; scrollLeft?: number };
}

const finiteNumber = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;

const positiveFinite = (value: unknown): number | null => {
    const num = finiteNumber(value);
    return num !== null && num > 0 ? num : null;
};

const getCurrentBodyWidth = (): number | null => {
    if (
        typeof document === 'undefined' ||
        !document.body ||
        typeof document.body.getBoundingClientRect !== 'function'
    ) {
        return null;
    }
    return positiveFinite(document.body.getBoundingClientRect().width);
};

const extractCandidateGeometry = (
    element: HTMLElement,
    screenSize: ScreenSizeSnapshot,
): CandidateGeometry | null => {
    const isInNestedFrame =
        typeof document !== 'undefined' &&
        Boolean(element.ownerDocument) &&
        element.ownerDocument !== document;
    const rawRect = isInNestedFrame
        ? getTopLevelViewportRect(element)
        : typeof element.getBoundingClientRect === 'function'
          ? element.getBoundingClientRect()
          : null;
    const vpX = finiteNumber(rawRect?.left) ?? finiteNumber(rawRect?.x);
    const vpY = finiteNumber(rawRect?.top) ?? finiteNumber(rawRect?.y);
    const pagePos = getNodeCoordinates(element, screenSize);
    const pageX = finiteNumber(pagePos?.left) ?? vpX;
    const pageY = finiteNumber(pagePos?.top) ?? vpY;

    if (pageX === null || pageY === null || vpX === null || vpY === null) {
        return null;
    }

    return {
        element,
        pageX,
        pageY,
        vpX,
        vpY,
        width: finiteNumber(rawRect?.width) ?? 0,
        positionMode: detectPositionMode(element),
    };
};

const rankCandidatesByDistance = (
    geometries: CandidateGeometry[],
    distanceFn: (geom: CandidateGeometry) => number,
): HypothesisRanking | null => {
    const scored: Array<{ element: HTMLElement; dist: number }> = [];
    for (const geom of geometries) {
        const dist = distanceFn(geom);
        if (!Number.isFinite(dist)) {
            continue;
        }
        scored.push({ element: geom.element, dist });
    }
    if (scored.length === 0) {
        return null;
    }
    scored.sort((a, b) => a.dist - b.dist);
    return {
        bestElement: scored[0].element,
        bestDistance: scored[0].dist,
        runnerUpDistance:
            scored.length > 1 ? scored[1].dist : Number.POSITIVE_INFINITY,
    };
};

const passesOptionAMargin = (ranking: HypothesisRanking): boolean => {
    if (!Number.isFinite(ranking.runnerUpDistance)) {
        return true;
    }
    if (ranking.runnerUpDistance <= 0) {
        return false;
    }
    return (
        ranking.bestDistance <=
        AMBIGUITY_MARGIN_RATIO * ranking.runnerUpDistance
    );
};

const evaluateConsensus = (
    rankings: Array<HypothesisRanking | null>,
    candidateCount: number,
    successReason: PositionRankingReason,
): RankByPositionResult => {
    if (rankings.some((r) => r === null)) {
        logAmbiguousStop('missing-position', candidateCount);
        return { winner: null, reason: 'missing-position' };
    }

    const validRankings = rankings as HypothesisRanking[];
    const hasStrictWinners = validRankings.every(
        (ranking) => ranking.bestDistance < ranking.runnerUpDistance,
    );
    const firstWinner = validRankings[0].bestElement;
    const allAgree =
        hasStrictWinners &&
        validRankings.every((ranking) => ranking.bestElement === firstWinner);

    if (!allAgree) {
        logAmbiguousStop('ambiguous-layout-disagreement', candidateCount);
        return { winner: null, reason: 'ambiguous-layout-disagreement' };
    }

    const bestFitRanking = validRankings.reduce((best, current) =>
        current.bestDistance < best.bestDistance ? current : best,
    );
    if (!passesOptionAMargin(bestFitRanking)) {
        logAmbiguousStop('ambiguous-margin', candidateCount);
        return { winner: null, reason: 'ambiguous-margin' };
    }

    return {
        winner: bestFitRanking.bestElement,
        reason: successReason,
    };
};

const computeMedianPositive = (values: number[]): number | null => {
    const positives = values
        .filter((val) => Number.isFinite(val) && val > 0)
        .sort((a, b) => a - b);
    if (positives.length === 0) {
        return null;
    }
    const mid = Math.floor(positives.length / 2);
    return positives.length % 2 === 1
        ? positives[mid]
        : (positives[mid - 1] + positives[mid]) / 2;
};

const relativeDiffExceeds = (
    a: number | null,
    b: number | null,
    threshold: number,
): boolean => {
    if (a === null || b === null || a <= 0 || b <= 0) {
        return false;
    }
    return Math.abs(a - b) / Math.max(a, b) > threshold;
};

const logAmbiguousStop = (
    reason: PositionRankingReason,
    candidateCount: number,
): void => {
    UDAConsoleLogger.info(
        `Playback spatial ranking stopped: reason=${reason} candidates=${candidateCount}`,
        2,
    );
};

/**
 * Ranks ambiguous candidate elements spatially without scaling Y by scrollable
 * `screenSize.page.height` and without triggering DOM mutations per candidate.
 *
 * - Fixed/sticky elements compare unscaled viewport coordinates when viewport size is
 *   unchanged, or require 3-anchor viewport consensus (top-left, bottom-right,
 *   proportional) when viewport dimensions change.
 * - Unchanged-width normal-flow elements compare unscaled `(x, y)` with Option A
 *   runner-up margin (`winnerDist <= 0.5 * runnerUpDist`).
 * - Changed-width or legacy 77%-squeeze elements require 3-layout consensus
 *   (left-anchored, centered, fluid — always with unscaled Y) and stop with
 *   `winner: null` (`Playback Error`) when hypotheses disagree or margins are tight.
 */
export const rankByPosition = (
    candidates: HTMLElement[],
    recordedNode:
        | SerializedDomNode
        | Record<string, unknown>
        | null
        | undefined,
    recordedLocator?: RecordedNodeLocator | null,
): RankByPositionResult => {
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return { winner: null, reason: 'empty' };
    }
    if (candidates.length === 1) {
        return { winner: candidates[0], reason: 'single' };
    }

    const rawNodeInfo = (recordedNode?.nodeInfo ?? null) as RawNodeInfo | null;
    if (!rawNodeInfo) {
        logAmbiguousStop('missing-position', candidates.length);
        return { winner: null, reason: 'missing-position' };
    }

    const recordedVpX =
        finiteNumber(rawNodeInfo.nodePosition?.left) ??
        finiteNumber(rawNodeInfo.nodePosition?.x);
    const recordedVpY =
        finiteNumber(rawNodeInfo.nodePosition?.top) ??
        finiteNumber(rawNodeInfo.nodePosition?.y);
    const recordedPageX =
        finiteNumber(rawNodeInfo.nodePagePosition?.left) ?? recordedVpX;
    const recordedPageY =
        finiteNumber(rawNodeInfo.nodePagePosition?.top) ?? recordedVpY;

    if (recordedPageX === null || recordedPageY === null) {
        logAmbiguousStop('missing-position', candidates.length);
        return { winner: null, reason: 'missing-position' };
    }

    // Measure screenSize and body width once (no per-candidate zoom-probe DOM mutations)
    const currentScreenSize = getScreenSize() as ScreenSizeSnapshot;
    const currentBodyWidth = getCurrentBodyWidth();
    const currentScreenPageWidth =
        positiveFinite(currentScreenSize?.page?.width) ??
        positiveFinite(currentScreenSize?.viewport?.width);
    const currentVpWidth =
        positiveFinite(currentScreenSize?.viewport?.width) ??
        positiveFinite(currentScreenSize?.page?.width);
    const currentVpHeight =
        positiveFinite(currentScreenSize?.viewport?.height) ??
        positiveFinite(currentScreenSize?.screen?.height);

    const geometries = candidates
        .map((el) => extractCandidateGeometry(el, currentScreenSize))
        .filter((geom): geom is CandidateGeometry => geom !== null);

    if (geometries.length === 0) {
        logAmbiguousStop('missing-position', candidates.length);
        return { winner: null, reason: 'missing-position' };
    }
    if (geometries.length === 1) {
        return { winner: geometries[0].element, reason: 'single' };
    }

    const recordedPositionMode = recordedLocator?.geometry?.positionMode;
    const isRecordedFixedOrSticky =
        recordedPositionMode === 'fixed' || recordedPositionMode === 'sticky';
    const allCandidatesFixedOrSticky = geometries.every(
        (geom) =>
            geom.positionMode === 'fixed' || geom.positionMode === 'sticky',
    );

    // 1. Fixed / sticky elements: scroll-immune viewport ranking
    if (
        (isRecordedFixedOrSticky || allCandidatesFixedOrSticky) &&
        recordedVpX !== null &&
        recordedVpY !== null
    ) {
        const matchingModeCandidates = isRecordedFixedOrSticky
            ? geometries.filter(
                  (geom) => geom.positionMode === recordedPositionMode,
              )
            : geometries;
        const pool =
            matchingModeCandidates.length > 0
                ? matchingModeCandidates
                : geometries;

        if (pool.length === 1) {
            return { winner: pool[0].element, reason: 'fixed-viewport' };
        }

        const recVpW =
            positiveFinite(rawNodeInfo.screenSize?.viewport?.width) ??
            positiveFinite(rawNodeInfo.screenSize?.page?.width);
        const recVpH =
            positiveFinite(rawNodeInfo.screenSize?.viewport?.height) ??
            positiveFinite(rawNodeInfo.screenSize?.screen?.height);

        const viewportChanged =
            relativeDiffExceeds(
                recVpW,
                currentVpWidth,
                PAGE_WIDTH_CHANGE_THRESHOLD,
            ) ||
            relativeDiffExceeds(
                recVpH,
                currentVpHeight,
                PAGE_WIDTH_CHANGE_THRESHOLD,
            );

        if (
            !viewportChanged ||
            !recVpW ||
            !recVpH ||
            !currentVpWidth ||
            !currentVpHeight
        ) {
            const ranking = rankCandidatesByDistance(pool, (geom) =>
                Math.hypot(geom.vpX - recordedVpX, geom.vpY - recordedVpY),
            );
            if (ranking && passesOptionAMargin(ranking)) {
                return {
                    winner: ranking.bestElement,
                    reason: 'fixed-viewport',
                };
            }
            logAmbiguousStop('ambiguous-margin', pool.length);
            return { winner: null, reason: 'ambiguous-margin' };
        }

        // Viewport resized: require 3-anchor consensus (top-left, bottom-right, proportional)
        const topLeftRanking = rankCandidatesByDistance(pool, (geom) =>
            Math.hypot(geom.vpX - recordedVpX, geom.vpY - recordedVpY),
        );
        const bottomRightTargetX = currentVpWidth - (recVpW - recordedVpX);
        const bottomRightTargetY = currentVpHeight - (recVpH - recordedVpY);
        const bottomRightRanking = rankCandidatesByDistance(pool, (geom) =>
            Math.hypot(
                geom.vpX - bottomRightTargetX,
                geom.vpY - bottomRightTargetY,
            ),
        );
        const propTargetX = (recordedVpX / recVpW) * currentVpWidth;
        const propTargetY = (recordedVpY / recVpH) * currentVpHeight;
        const proportionalRanking = rankCandidatesByDistance(pool, (geom) =>
            Math.hypot(geom.vpX - propTargetX, geom.vpY - propTargetY),
        );

        return evaluateConsensus(
            [topLeftRanking, bottomRightRanking, proportionalRanking],
            pool.length,
            'fixed-viewport',
        );
    }

    // 2. Normal flow elements: NEVER scale Y by screenSize.page.height.
    // Compare widths apples-to-apples: bodyRectWidth vs bodyRectWidth when both exist,
    // otherwise screenSize.page.width vs screenSize.page.width.
    const recordedBodyWidth = positiveFinite(
        recordedLocator?.geometry?.bodyRectWidth,
    );
    const recordedScreenPageWidth =
        positiveFinite(rawNodeInfo.screenSize?.page?.width) ??
        positiveFinite(rawNodeInfo.screenSize?.viewport?.width);

    const useBodyWidthPair =
        recordedBodyWidth !== null && currentBodyWidth !== null;
    const comparableRecordedWidth = useBodyWidthPair
        ? recordedBodyWidth
        : recordedScreenPageWidth;
    const comparableCurrentWidth = useBodyWidthPair
        ? currentBodyWidth
        : currentScreenPageWidth;

    const pageWidthChanged = relativeDiffExceeds(
        comparableRecordedWidth,
        comparableCurrentWidth,
        PAGE_WIDTH_CHANGE_THRESHOLD,
    );

    // Legacy 77% squeeze leaves html.clientWidth / page.width unchanged while shifting element width.
    // Suppress false triggers on heterogeneous candidate lists when any candidate still matches recorded width.
    const recordedElemWidth =
        positiveFinite(recordedLocator?.geometry?.width) ??
        positiveFinite(rawNodeInfo.nodePosition?.width);
    const candidateWidths = geometries.map((geom) => geom.width);
    const medianCandidateWidth = computeMedianPositive(candidateWidths);
    const anyCandidateMatchesRecordedWidth =
        recordedElemWidth !== null &&
        candidateWidths.some(
            (candW) =>
                candW > 0 &&
                !relativeDiffExceeds(
                    candW,
                    recordedElemWidth,
                    ELEMENT_WIDTH_SQUEEZE_THRESHOLD,
                ),
        );

    const squeezeWidthChanged =
        !anyCandidateMatchesRecordedWidth &&
        relativeDiffExceeds(
            medianCandidateWidth,
            recordedElemWidth,
            ELEMENT_WIDTH_SQUEEZE_THRESHOLD,
        );

    // 2a. Width unchanged (including dynamic page height changes): unscaled (pageX, pageY)
    if (!pageWidthChanged && !squeezeWidthChanged) {
        const ranking = rankCandidatesByDistance(geometries, (geom) =>
            Math.hypot(geom.pageX - recordedPageX, geom.pageY - recordedPageY),
        );
        if (ranking && passesOptionAMargin(ranking)) {
            const reason =
                comparableRecordedWidth !== null &&
                comparableCurrentWidth !== null
                    ? 'same-width'
                    : 'fallback-unscaled';
            return { winner: ranking.bestElement, reason };
        }
        logAmbiguousStop('ambiguous-margin', geometries.length);
        return { winner: null, reason: 'ambiguous-margin' };
    }

    // 2b. Width or squeeze changed: 3-layout consensus (left-anchored, centered, fluid) with unscaled Y
    const effectiveScaleX =
        pageWidthChanged && comparableRecordedWidth && comparableCurrentWidth
            ? comparableCurrentWidth / comparableRecordedWidth
            : recordedElemWidth && medianCandidateWidth
              ? medianCandidateWidth / recordedElemWidth
              : 1;

    // When legacy 77% squeeze left page.width unchanged, derive effectiveRecordedWidth from
    // effectiveScaleX so centeredRanking models the true container-center shift rather than
    // collapsing into leftRanking.
    const effectiveCurrentWidth =
        comparableCurrentWidth ??
        (comparableRecordedWidth
            ? comparableRecordedWidth * effectiveScaleX
            : 0);
    const effectiveRecordedWidth =
        pageWidthChanged && comparableRecordedWidth
            ? comparableRecordedWidth
            : effectiveCurrentWidth > 0 && effectiveScaleX > 0
              ? effectiveCurrentWidth / effectiveScaleX
              : (comparableRecordedWidth ?? 0);

    const recCenterX = effectiveRecordedWidth / 2;
    const curCenterX = effectiveCurrentWidth / 2;

    const leftRanking = rankCandidatesByDistance(geometries, (geom) =>
        Math.hypot(geom.pageX - recordedPageX, geom.pageY - recordedPageY),
    );
    const centeredTargetX = curCenterX + (recordedPageX - recCenterX);
    const centeredRanking = rankCandidatesByDistance(geometries, (geom) =>
        Math.hypot(geom.pageX - centeredTargetX, geom.pageY - recordedPageY),
    );
    const fluidTargetX = recordedPageX * effectiveScaleX;
    const fluidRanking = rankCandidatesByDistance(geometries, (geom) =>
        Math.hypot(geom.pageX - fluidTargetX, geom.pageY - recordedPageY),
    );

    return evaluateConsensus(
        [leftRanking, centeredRanking, fluidRanking],
        geometries.length,
        'layout-consensus',
    );
};
