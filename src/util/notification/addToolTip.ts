import { translate } from '../translate/translation';
import {
    createPopper,
    type Instance as PopperInstance,
    type Placement,
} from '@popperjs/core';
import { trigger, on } from '../node/events';
import { CONFIG } from '../../config';
import { getToolTipElement } from '../node/getToolTipElement';
import { getTooltipPositionClass } from '../node/getTooltipPositionClass';
import { getTopLevelViewportRect } from '../node/traverseRoots';
import { StorageUtil } from '../storage';
import type { RecordedObjectData } from '../../models/RecordedObjectData';
import type { UserClickNode } from '../../models/RecordingModels';

// Global variables to store the current Popper.js instance and related nodes.
let currentPopperInstance: PopperInstance | null = null;
let currentTooltipNode: HTMLElement | null = null;
let currentTooltipDivElement: HTMLElement | null = null;
let currentToolTipPositionClass = '';
let currentAvailablePositions: string[] = [];

/**
 * Adds a tooltip to a target element, positioned using Popper.js.
 *
 * @param invokingNode The node that triggered the tooltip.
 * @param tooltipNode The target element to which the tooltip is attached.
 * @param recordedData Data from a recording, which may contain tooltip information.
 * @param navigationCookieData Data from a navigation cookie.
 * @param enableClick A boolean to enable a click on the invoking node.
 * @param enableFocus A boolean to enable focus on the invoking node.
 * @param enableAnimate A boolean to enable animation.
 * @param message The message to be displayed in the tooltip.
 * @param showButtons A boolean to show buttons in the tooltip.
 * @param isNavigating A boolean indicating if a navigation is in progress.
 */
export const addToolTip = (
    invokingNode: HTMLElement | Element | ParentNode | Node | null | undefined,
    tooltipNode: HTMLElement | Element | ParentNode | Node | null | undefined,
    recordedData: UserClickNode | unknown = null,
    navigationCookieData?: unknown,
    enableClick = false,
    enableFocus = false,
    enableAnimate = false,
    message = translate('tooltipMessage'),
    showButtons = true,
    isNavigating = false,
) => {
    void navigationCookieData;
    void enableAnimate;
    void isNavigating;

    const targetNode = tooltipNode as HTMLElement;
    const invokeTarget = invokingNode as HTMLElement;
    const recordedStep = recordedData as UserClickNode | null;

    // If there is recorded data, extract the tooltip message from it.
    if (
        recordedStep !== null &&
        recordedStep !== undefined &&
        typeof recordedStep.objectdata === 'string'
    ) {
        const recordedNodeData = JSON.parse(
            recordedStep.objectdata,
        ) as RecordedObjectData;
        if (recordedNodeData?.meta?.tooltipInfo) {
            message = recordedNodeData.meta.tooltipInfo;
        } else if (
            (recordedNodeData?.meta?.selectedElement as unknown) === 'highlight'
        ) {
            message = translate('highLightTextElement');
        }
    }

    // Scroll the target element into view.
    targetNode.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'center',
    });

    // Create the tooltip element first so it is attached to the shadow DOM and
    // can be measured. Measuring a detached element yields a 0x0 box, which
    // makes the availability calculation always favour the first position.
    const tooltipDivElement = getToolTipElement(
        message,
        showButtons,
        () => {
            removeToolTip();
            StorageUtil.setToStore('off', CONFIG.RECORDING_IS_PLAYING, true);
            trigger('PausePlay', { action: 'PausePlay' });
        },
        'top',
    );

    // Measure the rendered tooltip and decide the placement from the space
    // actually available around the target element.
    const {
        finalCssClass: initialCssClass,
        availablePositions: initialAvailablePositions,
    } = getTooltipPositionClass(targetNode, tooltipDivElement);

    // Store references to the current tooltip and its related nodes for later updates.
    currentTooltipNode = targetNode;
    currentTooltipDivElement = tooltipDivElement;
    currentToolTipPositionClass = initialCssClass;
    currentAvailablePositions = initialAvailablePositions;

    // Create a Popper.js instance to manage the tooltip's position.
    // For elements inside a same-origin iframe, wrap in a virtual reference whose
    // bounding rect is translated into top-level viewport coordinates.
    const isInNestedFrame =
        Boolean(targetNode?.ownerDocument) &&
        targetNode.ownerDocument !== document;
    const popperReference: Parameters<typeof createPopper>[0] = isInNestedFrame
        ? {
              getBoundingClientRect: () =>
                  getTopLevelViewportRect(targetNode) as unknown as DOMRect,
          }
        : targetNode;

    // `flip` and `preventOverflow` keep the tooltip on screen even if the
    // availability calculation is affected by late layout changes.
    currentPopperInstance = createPopper(popperReference, tooltipDivElement, {
        placement: initialCssClass,
        modifiers: [
            { name: 'offset', options: { offset: [0, 12] } },
            {
                name: 'flip',
                options: {
                    padding: 10,
                    fallbackPlacements: ['top', 'right', 'bottom', 'left'],
                    allowedAutoPlacements: ['top', 'right', 'bottom', 'left'],
                },
            },
            {
                name: 'preventOverflow',
                options: {
                    boundary: 'viewport',
                    padding: 10,
                },
            },
            {
                name: 'arrow',
                options: { padding: 5, element: '[data-popper-arrow]' },
            },
        ],
    });

    // Listen for custom events to change the tooltip's position.
    on<CustomEvent<{ position?: string }>>('ChangeTooltipPosition', (event) => {
        if (currentPopperInstance && event.detail?.position) {
            updateTooltipPosition(event.detail.position);
        }
    });

    // If buttons are shown, attach event listeners to them.
    if (showButtons) {
        const shadowRoot =
            document.getElementById('udan-react-root')?.shadowRoot;

        // Attach an event listener to the 'continue' button.
        const continueBtn = shadowRoot?.getElementById('uda-autoplay-continue');
        if (continueBtn) {
            continueBtn.addEventListener('click', () => {
                removeToolTip();
                trigger('ContinuePlay', { action: 'ContinuePlay' });
            });
        }

        // After a short delay, focus or click the invoking node if enabled.
        setTimeout(function () {
            if (
                StorageUtil.getFromStore(CONFIG.RECORDING_IS_PLAYING, true) !==
                'on'
            )
                return;
            if (enableFocus) {
                invokeTarget.focus();
            }
            if (enableClick) {
                invokeTarget.click();
            }
        }, CONFIG.DEBOUNCE_INTERVAL);
    }
};

/**
 * Updates the tooltip's position based on the user's selection.
 * @param position The new position for the tooltip ('top', 'right', 'bottom', or 'left').
 */
export const updateTooltipPosition = (position: string) => {
    if (
        !currentPopperInstance ||
        !currentTooltipNode ||
        !currentTooltipDivElement
    )
        return;

    const { finalCssClass, availablePositions } = getTooltipPositionClass(
        currentTooltipNode,
        currentTooltipDivElement,
        position,
        currentToolTipPositionClass,
        currentAvailablePositions,
    );
    currentToolTipPositionClass = finalCssClass;
    currentAvailablePositions = availablePositions;

    // Update the 'placement' option of the Popper.js instance.
    currentPopperInstance.setOptions((options) => ({
        ...options,
        placement: currentToolTipPositionClass as Placement,
    }));

    // Force an update to apply the changes immediately.
    currentPopperInstance.update();
};

/**
 * Removes the tooltip element from the DOM.
 */
export const removeToolTip = () => {
    // Reset the global references.
    currentPopperInstance = null;
    currentTooltipNode = null;
    currentTooltipDivElement = null;

    const shadowRoot = document.getElementById('udan-react-root')?.shadowRoot;
    const toolTipExists = shadowRoot?.getElementById('uda-tooltip');
    if (shadowRoot && toolTipExists) {
        shadowRoot.removeChild(toolTipExists);
    }
};
