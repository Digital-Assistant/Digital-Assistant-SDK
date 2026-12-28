/**
 * Result of applying playback exclusion and rendered-candidate preference.
 */
export interface RenderedPreferenceResult<T extends Element> {
    candidates: T[];
    usedRenderedFilter: boolean;
    eligibleCount: number;
    renderedCount: number;
}

const isElementInert = (element: Element): boolean =>
    Boolean((element as HTMLElement & { inert?: boolean }).inert) ||
    element.hasAttribute('inert');

const hasActiveUdaIgnoreClick = (element: Element): boolean => {
    if (!element.hasAttribute('udaIgnoreClick')) {
        return false;
    }
    const raw = (element.getAttribute('udaIgnoreClick') ?? '')
        .trim()
        .toLowerCase();
    return raw !== 'false' && raw !== '0';
};

const isSubtreeBoundaryExcluded = (element: Element): boolean =>
    element.id === 'udan-react-root' ||
    Boolean(element.classList?.contains('uda_exclude')) ||
    isElementInert(element);

const getShadowHost = (root: Node | null): Element | null => {
    if (!root || root.nodeType !== 11 || !('host' in root)) {
        return null;
    }
    const host = (root as ShadowRoot).host as Element | null | undefined;
    return host && host.nodeType === 1 ? host : null;
};

const getHostFrameElement = (element: Element): Element | null => {
    try {
        const frameEl = element.ownerDocument?.defaultView?.frameElement;
        return frameEl && frameEl.nodeType === 1 ? (frameEl as Element) : null;
    } catch {
        return null;
    }
};

/**
 * Returns `true` when an element (or any ancestor across Shadow DOM and
 * same-origin iframe boundaries) belongs to an excluded subtree:
 * `#udan-react-root`, `.uda_exclude`, or `[inert]`.
 *
 * Unlike `isExcludedPlaybackElement`, this does NOT treat `[udaIgnoreClick]`
 * as subtree-inherited so interactive descendants inside containers like
 * `#content` or `.tabs` remain traversable.
 */
export const isExcludedSubtreeElement = (
    element: Element | null | undefined,
): boolean => {
    if (!element) {
        return true;
    }

    const visited = new Set<Element>();
    let current: Element | null = element;
    while (current && !visited.has(current)) {
        visited.add(current);
        if (isSubtreeBoundaryExcluded(current)) {
            return true;
        }
        if (current.parentElement) {
            current = current.parentElement;
            continue;
        }
        const root: Node | null =
            typeof current.getRootNode === 'function'
                ? current.getRootNode()
                : null;
        const shadowHost = getShadowHost(root);
        if (shadowHost) {
            current = shadowHost;
            continue;
        }
        current = getHostFrameElement(current);
    }

    return false;
};

/**
 * Returns `true` when an element belongs to UDA's own UI, is inside an
 * excluded subtree (`.uda_exclude`, `[inert]`, `#udan-react-root` across
 * Shadow DOM and same-origin iframes), or itself carries an active
 * `[udaIgnoreClick]` attribute (self-only, matching `recordUserClick`).
 */
export const isExcludedPlaybackElement = (
    element: Element | null | undefined,
): boolean => {
    if (!element) {
        return true;
    }
    if (hasActiveUdaIgnoreClick(element)) {
        return true;
    }
    return isExcludedSubtreeElement(element);
};

const readComputedStyle = (element: Element): CSSStyleDeclaration | null => {
    const view =
        element.ownerDocument?.defaultView ??
        (typeof window !== 'undefined' ? window : null);

    if (!view || typeof view.getComputedStyle !== 'function') {
        return null;
    }

    try {
        return view.getComputedStyle(element);
    } catch {
        return null;
    }
};

const hasRenderedDescendant = (element: Element): boolean => {
    const children = element.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (
            typeof child.getClientRects === 'function' &&
            child.getClientRects().length > 0
        ) {
            return true;
        }
        if (hasRenderedDescendant(child)) {
            return true;
        }
    }
    return false;
};

const isElementRenderedAssumingEligible = (element: Element): boolean => {
    const style = readComputedStyle(element);
    if (
        style &&
        (style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse')
    ) {
        return false;
    }

    if (
        typeof element.getClientRects === 'function' &&
        element.getClientRects().length > 0
    ) {
        return true;
    }

    // `display: contents` generates no box of its own while its children still render in layout.
    if (style && style.display === 'contents') {
        if (hasRenderedDescendant(element)) {
            return true;
        }
        if ((element.textContent ?? '').trim() !== '') {
            let ancestor: Element | null = element.parentElement;
            while (ancestor) {
                const ancestorStyle = readComputedStyle(ancestor);
                if (
                    ancestorStyle &&
                    (ancestorStyle.display === 'none' ||
                        ancestorStyle.visibility === 'hidden' ||
                        ancestorStyle.visibility === 'collapse')
                ) {
                    return false;
                }
                if (
                    typeof ancestor.getClientRects === 'function' &&
                    ancestor.getClientRects().length > 0
                ) {
                    return true;
                }
                if (!ancestorStyle || ancestorStyle.display !== 'contents') {
                    return false;
                }
                ancestor = ancestor.parentElement;
            }
        }
    }

    return false;
};

/**
 * Returns `true` when an element is rendered in layout and not hidden via
 * `visibility: hidden` / `visibility: collapse` or `display: none`.
 * Intentionally never filters on `opacity` so visually hidden custom inputs
 * styled with `opacity: 0` remain eligible.
 */
export const isRendered = (element: Element | null | undefined): boolean => {
    if (!element || isExcludedPlaybackElement(element)) {
        return false;
    }
    return isElementRenderedAssumingEligible(element);
};

/**
 * Excludes UDA UI / `[inert]` / self-`[udaIgnoreClick]` elements unconditionally,
 * then prefers rendered candidates over hidden duplicates. Falls back to the
 * non-excluded hidden list only when zero candidates are rendered (preserving
 * custom hidden checkboxes, radios, and file inputs).
 */
export const preferRenderedCandidates = <T extends Element>(
    candidates: T[],
): RenderedPreferenceResult<T> => {
    const eligible = candidates.filter(
        (candidate) => !isExcludedPlaybackElement(candidate),
    );
    const rendered = eligible.filter((candidate) =>
        isElementRenderedAssumingEligible(candidate),
    );

    if (rendered.length > 0) {
        return {
            candidates: rendered,
            usedRenderedFilter: true,
            eligibleCount: eligible.length,
            renderedCount: rendered.length,
        };
    }

    return {
        candidates: eligible,
        usedRenderedFilter: false,
        eligibleCount: eligible.length,
        renderedCount: 0,
    };
};
