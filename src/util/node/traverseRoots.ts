import {
    isExcludedPlaybackElement,
    isExcludedSubtreeElement,
} from './isRendered';

const MAX_ROOT_NESTING_DEPTH = 10;

export interface ViewportRectLike {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
    x: number;
    y: number;
}

const getSameOriginIframeDocument = (element: Element): Document | null => {
    if (element.nodeName.toLowerCase() !== 'iframe') {
        return null;
    }
    try {
        const iframeDoc = (element as HTMLIFrameElement).contentDocument;
        return iframeDoc && iframeDoc.nodeType === 9 ? iframeDoc : null;
    } catch {
        // Cross-origin iframes throw SecurityError when reading contentDocument.
        return null;
    }
};

/**
 * Returns `element`'s bounding rect translated into top-level viewport
 * coordinates by accumulating ancestor same-origin `frameElement` offsets.
 */
export const getTopLevelViewportRect = (
    element: Element | null | undefined,
): ViewportRectLike => {
    const empty: ViewportRectLike = {
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
    };
    if (!element || typeof element.getBoundingClientRect !== 'function') {
        return empty;
    }

    let rect: DOMRect;
    try {
        rect = element.getBoundingClientRect();
    } catch {
        return empty;
    }

    let offsetX = 0;
    let offsetY = 0;
    const visitedFrames = new Set<Element>();
    let currentDoc: Document | null | undefined = element.ownerDocument;
    let hops = 0;

    while (currentDoc && hops < MAX_ROOT_NESTING_DEPTH) {
        let frameEl: Element | null = null;
        try {
            const candidate: Element | null | undefined =
                currentDoc.defaultView?.frameElement;
            frameEl = candidate && candidate.nodeType === 1 ? candidate : null;
        } catch {
            break;
        }
        if (!frameEl || visitedFrames.has(frameEl)) {
            break;
        }
        visitedFrames.add(frameEl);
        try {
            const frameRect = frameEl.getBoundingClientRect();
            offsetX += frameRect.left || 0;
            offsetY += frameRect.top || 0;
        } catch {
            break;
        }
        currentDoc = frameEl.ownerDocument;
        hops += 1;
    }

    const left = (rect.left || 0) + offsetX;
    const top = (rect.top || 0) + offsetY;
    const width = rect.width || 0;
    const height = rect.height || 0;

    return {
        top,
        left,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
    };
};

const scanContainerForSecondaryRoots = (
    startContainer: Element | ShadowRoot,
    roots: Array<Document | ShadowRoot>,
    visited: Set<Node>,
    rootDepth: number,
): void => {
    if (rootDepth > MAX_ROOT_NESTING_DEPTH) {
        return;
    }

    // Walk light-DOM descendants iteratively without incrementing rootDepth so deeply
    // nested enterprise DOMs (>10 div levels) never hide ShadowRoots or iframes.
    const stack: Array<Element | ShadowRoot> = [startContainer];

    while (stack.length > 0) {
        const container = stack.pop();
        if (!container) {
            continue;
        }

        let children: HTMLCollection | null = null;
        try {
            children =
                'children' in container && container.children
                    ? container.children
                    : null;
        } catch {
            continue;
        }
        if (!children) {
            continue;
        }

        // Push in reverse so stack pops in DOM order.
        for (let i = children.length - 1; i >= 0; i--) {
            let child: Element | undefined;
            try {
                child = children[i];
            } catch {
                continue;
            }
            if (!child || visited.has(child)) {
                continue;
            }
            visited.add(child);

            // Prune excluded subtrees (#udan-react-root, .uda_exclude, [inert]),
            // NOT self-only [udaIgnoreClick] containers such as #content or .tabs.
            if (isExcludedSubtreeElement(child)) {
                continue;
            }

            stack.push(child);

            if (rootDepth < MAX_ROOT_NESTING_DEPTH) {
                try {
                    const shadowRoot = (child as HTMLElement).shadowRoot;
                    if (shadowRoot && !visited.has(shadowRoot)) {
                        visited.add(shadowRoot);
                        roots.push(shadowRoot);
                        scanContainerForSecondaryRoots(
                            shadowRoot,
                            roots,
                            visited,
                            rootDepth + 1,
                        );
                    }
                } catch {
                    // Ignore unreadable shadowRoot.
                }

                const iframeDoc = getSameOriginIframeDocument(child);
                if (iframeDoc && !visited.has(iframeDoc)) {
                    visited.add(iframeDoc);
                    roots.push(iframeDoc);
                    try {
                        const iframeStart =
                            iframeDoc.body ?? iframeDoc.documentElement;
                        if (iframeStart) {
                            scanContainerForSecondaryRoots(
                                iframeStart,
                                roots,
                                visited,
                                rootDepth + 1,
                            );
                        }
                    } catch {
                        // Ignore cross-origin navigation mid-traversal.
                    }
                }
            }
        }
    }
};

/**
 * Collects the starting document plus all non-excluded open ShadowRoots and
 * same-origin iframe documents reachable from it (never calling
 * `document.querySelectorAll` or `document.getElementsByTagName`).
 */
export const collectSearchRoots = (
    rootDoc: Document | null | undefined = typeof document !== 'undefined'
        ? document
        : null,
): Array<Document | ShadowRoot> => {
    if (!rootDoc) {
        return [];
    }
    const roots: Array<Document | ShadowRoot> = [rootDoc];
    const visited = new Set<Node>([rootDoc]);
    const startElement = rootDoc.body ?? rootDoc.documentElement;
    if (startElement) {
        scanContainerForSecondaryRoots(startElement, roots, visited, 0);
    }
    return roots;
};

/**
 * Runs `querySelectorAll(selector)` across the primary document, all
 * non-excluded open ShadowRoots, and all same-origin iframe documents.
 * Preserves direct calls on `rootDoc.querySelectorAll(selector)` when no
 * secondary roots exist so unit-test spies/mocks behave identically.
 */
export const querySelectorAllDeep = (
    selector: string,
    rootDoc: Document | null | undefined = typeof document !== 'undefined'
        ? document
        : null,
): Element[] => {
    if (!rootDoc || !selector) {
        return [];
    }
    const roots = collectSearchRoots(rootDoc);
    const seen = new Set<Element>();
    const results: Element[] = [];

    for (let i = 0; i < roots.length; i++) {
        const root = roots[i];
        let matches: ArrayLike<Element> = [];
        if (i === 0) {
            matches = root.querySelectorAll(selector);
        } else {
            try {
                matches = root.querySelectorAll(selector);
            } catch {
                matches = [];
            }
        }
        for (let j = 0; j < matches.length; j++) {
            const el = matches[j];
            if (el && !seen.has(el)) {
                seen.add(el);
                results.push(el);
            }
        }
    }

    return results;
};

/**
 * Collects elements matching `tagName` across the primary document, all
 * non-excluded open ShadowRoots, and all same-origin iframe documents.
 * Uses `getElementsByTagName` on Document roots and `querySelectorAll` on
 * ShadowRoots (which do not implement `getElementsByTagName`).
 */
export const getElementsByTagNameDeep = (
    tagName: string,
    rootDoc: Document | null | undefined = typeof document !== 'undefined'
        ? document
        : null,
): Element[] => {
    if (!rootDoc || !tagName) {
        return [];
    }
    const trimmed = tagName.trim();
    if (trimmed === '') {
        return [];
    }
    const lowerTag = trimmed.toLowerCase();
    const roots = collectSearchRoots(rootDoc);
    const seen = new Set<Element>();
    const results: Element[] = [];

    for (const root of roots) {
        let matches: ArrayLike<Element> = [];
        try {
            if (
                'getElementsByTagName' in root &&
                typeof root.getElementsByTagName === 'function'
            ) {
                matches = root.getElementsByTagName(trimmed);
            } else if (typeof root.querySelectorAll === 'function') {
                matches = root.querySelectorAll(lowerTag);
            }
        } catch {
            matches = [];
        }
        for (let j = 0; j < matches.length; j++) {
            const el = matches[j];
            if (el && !seen.has(el)) {
                seen.add(el);
                results.push(el);
            }
        }
    }

    return results;
};

/**
 * Collects all eligible elements within `rootBody` (preserving
 * `rootBody.querySelectorAll('*')`), plus all eligible elements inside
 * non-excluded open ShadowRoots and same-origin iframe bodies. Always skips
 * `#udan-react-root` (and its shadow root), `.uda_exclude`, and `[inert]`
 * subtrees, as well as self-`[udaIgnoreClick]` elements.
 */
export const collectElementsForRecording = (
    rootBody: Element | null | undefined = typeof document !== 'undefined'
        ? document.body
        : null,
): Element[] => {
    if (!rootBody) {
        return [];
    }

    const results: Element[] = [];
    const seen = new Set<Node>([rootBody]);
    if (rootBody.ownerDocument) {
        seen.add(rootBody.ownerDocument);
    }
    const secondaryRoots: Array<Document | ShadowRoot> = [];

    const lightElements = rootBody.querySelectorAll('*');
    for (let i = 0; i < lightElements.length; i++) {
        const el = lightElements[i];
        if (!el || seen.has(el)) {
            continue;
        }
        seen.add(el);

        if (isExcludedSubtreeElement(el)) {
            continue;
        }
        if (!isExcludedPlaybackElement(el)) {
            results.push(el);
        }

        try {
            const shadowRoot = (el as HTMLElement).shadowRoot;
            if (shadowRoot && !seen.has(shadowRoot)) {
                seen.add(shadowRoot);
                secondaryRoots.push(shadowRoot);
            }
        } catch {
            // Ignore unreadable shadowRoot.
        }

        const iframeDoc = getSameOriginIframeDocument(el);
        if (iframeDoc && !seen.has(iframeDoc)) {
            seen.add(iframeDoc);
            secondaryRoots.push(iframeDoc);
        }
    }

    const queue: Array<{ root: Document | ShadowRoot; depth: number }> =
        secondaryRoots.map((root) => ({ root, depth: 1 }));

    while (queue.length > 0) {
        const item = queue.shift();
        if (!item || item.depth > MAX_ROOT_NESTING_DEPTH) {
            continue;
        }
        let queryTarget: ParentNode | null = null;
        try {
            queryTarget =
                item.root.nodeType === 9
                    ? ((item.root as Document).body ??
                      (item.root as Document).documentElement)
                    : item.root;
        } catch {
            continue;
        }
        if (
            !queryTarget ||
            typeof queryTarget.querySelectorAll !== 'function'
        ) {
            continue;
        }

        let descendants: ArrayLike<Element> = [];
        try {
            descendants = queryTarget.querySelectorAll('*');
        } catch {
            continue;
        }

        for (let i = 0; i < descendants.length; i++) {
            const el = descendants[i];
            if (!el || seen.has(el)) {
                continue;
            }
            seen.add(el);

            if (isExcludedSubtreeElement(el)) {
                continue;
            }
            if (!isExcludedPlaybackElement(el)) {
                results.push(el);
            }

            if (item.depth < MAX_ROOT_NESTING_DEPTH) {
                try {
                    const nestedShadow = (el as HTMLElement).shadowRoot;
                    if (nestedShadow && !seen.has(nestedShadow)) {
                        seen.add(nestedShadow);
                        queue.push({
                            root: nestedShadow,
                            depth: item.depth + 1,
                        });
                    }
                } catch {
                    // Ignore unreadable shadowRoot.
                }

                const nestedIframeDoc = getSameOriginIframeDocument(el);
                if (nestedIframeDoc && !seen.has(nestedIframeDoc)) {
                    seen.add(nestedIframeDoc);
                    queue.push({
                        root: nestedIframeDoc,
                        depth: item.depth + 1,
                    });
                }
            }
        }
    }

    return results;
};
