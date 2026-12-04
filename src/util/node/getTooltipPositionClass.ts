import { getScreenSize } from '../screen/getScreenSize';

/**
 * Defines the possible base positions for a tooltip.
 */
type TooltipPosition = 'top' | 'right' | 'bottom' | 'left';

/**
 * Defines the possible position variants, including start and end modifiers.
 */
type TooltipPositionVariant =
    | TooltipPosition
    | `${TooltipPosition}-start`
    | `${TooltipPosition}-end`;

/**
 * Represents the available space (gaps) around a target element.
 */
interface DirectionalGaps {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

/**
 * Represents the dimensions of a rendered element.
 */
interface ElementDimensions {
    width: number;
    height: number;
}

/**
 * Represents the result of a tooltip position calculation.
 */
interface TooltipPositionResult {
    finalCssClass: TooltipPositionVariant;
    availablePositions: TooltipPosition[];
}

/**
 * The order in which candidate positions are considered.
 */
const POSITION_ORDER: TooltipPosition[] = ['top', 'right', 'bottom', 'left'];

/**
 * Reads the viewport bounds used to decide how much space is on screen.
 * The browser viewport is used (not the physical monitor) because the target
 * element's `getBoundingClientRect` is expressed in viewport coordinates.
 *
 * @returns The width and height of the viewport.
 */
const getViewportDimensions = (): ElementDimensions => {
    const screenSize = getScreenSize();

    const fallbackWidth =
        typeof document !== 'undefined'
            ? document.documentElement?.clientWidth
            : 0;
    const fallbackHeight =
        typeof document !== 'undefined'
            ? document.documentElement?.clientHeight
            : 0;

    return {
        width: screenSize?.viewport?.width || fallbackWidth || 0,
        height: screenSize?.viewport?.height || fallbackHeight || 0,
    };
};

/**
 * Measures a rendered element.
 *
 * @param element The element to measure.
 * @returns The width and height of the element, or zero when unavailable.
 */
const measureElement = (element: HTMLElement): ElementDimensions => {
    const rect =
        typeof element?.getBoundingClientRect === 'function'
            ? element.getBoundingClientRect()
            : null;

    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
};

/**
 * Extracts the base position from a position class string that might include modifiers (e.g., 'top-start').
 *
 * @param positionClass The position class string.
 * @returns The base `TooltipPosition` or `null` if not found.
 */
const getBasePosition = (positionClass: string): TooltipPosition | null => {
    if (!positionClass) return null;

    if (positionClass.startsWith('right')) return 'right';
    if (positionClass.startsWith('left')) return 'left';
    if (positionClass.startsWith('top')) return 'top';
    if (positionClass.startsWith('bottom')) return 'bottom';

    return null;
};

/**
 * Returns how much space a position needs along its primary axis.
 */
const spaceNeededFor = (
    position: TooltipPosition,
    tooltipDimensions: ElementDimensions,
    padding: number,
): number =>
    position === 'top' || position === 'bottom'
        ? tooltipDimensions.height + padding
        : tooltipDimensions.width + padding;

/**
 * Calculates the available positions for a tooltip based on the gaps around the target element
 * and the dimensions of the tooltip.
 *
 * A side is available only when the gap on that side fits the tooltip plus padding.
 *
 * @param gaps The gaps around the target element.
 * @param tooltipDimensions The width and height of the tooltip.
 * @param padding The padding to maintain around the tooltip.
 * @returns An array of available `TooltipPosition` values, in candidate order.
 */
const calculateAvailablePositions = (
    gaps: DirectionalGaps,
    tooltipDimensions: ElementDimensions,
    padding: number,
): TooltipPosition[] =>
    POSITION_ORDER.filter(
        (position) =>
            gaps[position] >=
            spaceNeededFor(position, tooltipDimensions, padding),
    );

/**
 * Picks the available position with the most remaining space (slack).
 */
const pickPositionWithMostSpace = (
    positions: TooltipPosition[],
    gaps: DirectionalGaps,
    tooltipDimensions: ElementDimensions,
    padding: number,
): TooltipPosition =>
    positions.reduce((best, position) => {
        const slack =
            gaps[position] -
            spaceNeededFor(position, tooltipDimensions, padding);
        const bestSlack =
            gaps[best] - spaceNeededFor(best, tooltipDimensions, padding);
        return slack > bestSlack ? position : best;
    }, positions[0]);

/**
 * Picks the preferred position: vertical sides (top/bottom) win over
 * horizontal ones, so a tooltip for an element near the top is placed below
 * (or above) rather than to the side. Within the chosen group the side with
 * the most remaining space wins.
 */
const pickPreferredPosition = (
    positions: TooltipPosition[],
    gaps: DirectionalGaps,
    tooltipDimensions: ElementDimensions,
    padding: number,
): TooltipPosition => {
    const vertical = positions.filter(
        (position) => position === 'top' || position === 'bottom',
    );
    const pool = vertical.length > 0 ? vertical : positions;
    return pickPositionWithMostSpace(pool, gaps, tooltipDimensions, padding);
};

/**
 * Picks the position with the largest gap, used as a last resort when nothing fits.
 */
const pickPositionWithLargestGap = (
    gaps: DirectionalGaps,
): TooltipPosition | null =>
    POSITION_ORDER.reduce<TooltipPosition | null>(
        (best, position) =>
            best === null || gaps[position] > gaps[best] ? position : best,
        null,
    );

/**
 * Applies position modifiers (e.g., '-start', '-end') based on available space.
 * These modifiers keep the tooltip aligned with the target's edge on the
 * cross-axis so it does not overflow the viewport.
 *
 * @param basePosition The base position ('top', 'right', 'bottom', 'left').
 * @param gaps The gaps around the target element.
 * @param tooltipDimensions The width and height of the tooltip.
 * @param padding The padding to maintain around the tooltip.
 * @returns The `TooltipPositionVariant` with the appropriate modifier.
 */
const applyPositionModifiers = (
    basePosition: TooltipPosition,
    gaps: DirectionalGaps,
    tooltipDimensions: ElementDimensions,
    padding: number,
): TooltipPositionVariant => {
    let finalPosition: TooltipPositionVariant = basePosition;

    switch (basePosition) {
        case 'right':
        case 'left':
            if (gaps.top < tooltipDimensions.height + padding) {
                finalPosition = `${basePosition}-start`;
            } else if (gaps.bottom < tooltipDimensions.height + padding) {
                finalPosition = `${basePosition}-end`;
            }
            break;
        case 'top':
        case 'bottom':
            if (gaps.left < tooltipDimensions.width + padding) {
                finalPosition = `${basePosition}-start`;
            } else if (gaps.right < tooltipDimensions.width + padding) {
                finalPosition = `${basePosition}-end`;
            }
            break;
    }

    return finalPosition;
};

/**
 * Determines the optimal position for a tooltip relative to its target element.
 *
 * The decision is driven by the space actually available on screen around the
 * target: a side is chosen only when the tooltip fits there. The previous
 * position is used as a tie-breaker and fallback, never as the primary signal.
 *
 * @param targetElement The element the tooltip is attached to.
 * @param tooltipElement The tooltip element itself (must be rendered for an accurate measurement).
 * @param selectedPosition The preferred position, or 'auto' to determine automatically.
 * @param currentToolTipPositionClass The current position class if the tooltip is already positioned.
 * @param availablePositionsForElement A list of allowed positions for this element.
 * @returns An object containing the final CSS class and a list of available positions.
 */
export const getTooltipPositionClass = (
    targetElement: HTMLElement,
    tooltipElement: HTMLElement,
    selectedPosition: string = 'auto',
    currentToolTipPositionClass: string = '',
    availablePositionsForElement: string[] = [],
): TooltipPositionResult => {
    const PADDING = 30;
    const DEFAULT_POSITION: TooltipPosition = 'right';

    const viewport = getViewportDimensions();

    const maxWidth = Math.min(300, viewport.width * 0.8);

    // Only constrain the width here. Do not set overflow on the tooltip box:
    // the arrow protrudes with negative offsets, and any non-visible overflow
    // turns the tooltip into a clipping container that hides the arrow.
    tooltipElement.style.maxWidth = `${Math.max(0, maxWidth)}px`;

    const tooltipDimensions = measureElement(tooltipElement);
    const targetRect =
        typeof targetElement?.getBoundingClientRect === 'function'
            ? targetElement.getBoundingClientRect()
            : { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };

    const gaps: DirectionalGaps = {
        top: targetRect.top,
        right: viewport.width - targetRect.right,
        bottom: viewport.height - targetRect.bottom,
        left: targetRect.left,
    };

    const availablePositions = calculateAvailablePositions(
        gaps,
        tooltipDimensions,
        PADDING,
    );

    const allowedBases = availablePositionsForElement
        .map((position) => getBasePosition(position))
        .filter((position): position is TooltipPosition => position !== null);

    const usablePositions = allowedBases.length
        ? availablePositions.filter((position) =>
              allowedBases.includes(position),
          )
        : availablePositions;

    const requestedBase =
        selectedPosition !== 'auto' ? getBasePosition(selectedPosition) : null;

    let finalBase: TooltipPosition;

    if (requestedBase && usablePositions.includes(requestedBase)) {
        finalBase = requestedBase;
    } else if (usablePositions.length > 0) {
        finalBase = pickPreferredPosition(
            usablePositions,
            gaps,
            tooltipDimensions,
            PADDING,
        );
    } else {
        finalBase =
            getBasePosition(currentToolTipPositionClass) ||
            pickPositionWithLargestGap(gaps) ||
            DEFAULT_POSITION;
    }

    const finalCssClass = applyPositionModifiers(
        finalBase,
        gaps,
        tooltipDimensions,
        PADDING,
    );

    return { finalCssClass, availablePositions };
};
