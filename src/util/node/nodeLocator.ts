import type {
    RecordedNodeLocator,
    RecordedNodeLocatorContext,
    RecordedNodeLocatorGeometry,
    RecordedNodeLocatorSemantic,
    RecordedObjectData,
} from '../../models/RecordedObjectData';
import { escapeCssAttrValue, escapeCssIdentifier } from './escapeCssIdentifier';
import { getClickedInputLabels } from './getClickedInputLabels';
import { isExcludedPlaybackElement } from './isRendered';

const MAX_STRUCTURAL_PATH_LENGTH = 1000;

const TEST_ID_ATTRIBUTES = [
    'data-testid',
    'data-test-id',
    'data-qa',
    'data-cy',
    'data-automation-id',
] as const;

const LANDMARK_TAGS = new Set([
    'form',
    'nav',
    'main',
    'section',
    'table',
    'article',
]);

const ROW_CONTAINER_TAGS = new Set(['tr', 'li', 'article']);
const ROW_CONTAINER_ROLES = new Set(['row', 'listitem', 'article']);
const PAGE_BOUNDARY_TAGS = new Set([
    'body',
    'html',
    'main',
    'table',
    'tbody',
    'thead',
    'tfoot',
    'ul',
    'ol',
    'form',
]);

const DYNAMIC_ID_PATTERNS: RegExp[] = [
    /^mat-(?:mdc-)?(?:input|select|option|checkbox|radio|tab|chip|autocomplete|datepicker|dialog|menu|expansion-panel-header|slide-toggle|form-field-label)[a-z0-9_-]*-\d+$/i,
    /^(?:ngb|cdk|mui|radix|headlessui|select2)-[a-z0-9_-]*\d+$/i,
    /^:r[0-9a-z]+:$/i,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    /^\d+$/,
    /^[0-9a-f]{16,}$/i,
];

// Standard FIPS 180-4 SHA-256 round constants for deterministic synchronous hashing
// across HTTPS, HTTP, and jsdom contexts without requiring SubtleCrypto.
const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const encodeUtf8 = (input: string): Uint8Array => {
    const bytes: number[] = [];
    for (let i = 0; i < input.length; i++) {
        let codePoint = input.charCodeAt(i);
        if (
            codePoint >= 0xd800 &&
            codePoint <= 0xdbff &&
            i + 1 < input.length
        ) {
            const next = input.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                codePoint =
                    ((codePoint - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
                i += 1;
            }
        }
        if (codePoint < 0x80) {
            bytes.push(codePoint);
        } else if (codePoint < 0x800) {
            bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
        } else if (codePoint < 0x10000) {
            bytes.push(
                0xe0 | (codePoint >> 12),
                0x80 | ((codePoint >> 6) & 0x3f),
                0x80 | (codePoint & 0x3f),
            );
        } else {
            bytes.push(
                0xf0 | (codePoint >> 18),
                0x80 | ((codePoint >> 12) & 0x3f),
                0x80 | ((codePoint >> 6) & 0x3f),
                0x80 | (codePoint & 0x3f),
            );
        }
    }
    return new Uint8Array(bytes);
};

const rotr = (value: number, bits: number): number =>
    (value >>> bits) | (value << (32 - bits));

const sha256Hex = (input: string): string => {
    const data = encodeUtf8(input);
    const bitLength = data.length * 8;
    const paddedLength = Math.ceil((data.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    padded.set(data);
    padded[data.length] = 0x80;

    const view = new DataView(padded.buffer);
    const highBits = Math.floor(bitLength / 0x100000000);
    const lowBits = bitLength >>> 0;
    view.setUint32(paddedLength - 8, highBits, false);
    view.setUint32(paddedLength - 4, lowBits, false);

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLength; offset += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = view.getUint32(offset + i * 4, false);
        }
        for (let i = 16; i < 64; i++) {
            const s0 =
                rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 =
                rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }

        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        let f = h5;
        let g = h6;
        let h = h7;

        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (s0 + maj) >>> 0;

            h = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }

        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
        h5 = (h5 + f) >>> 0;
        h6 = (h6 + g) >>> 0;
        h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map((part) => part.toString(16).padStart(8, '0'))
        .join('');
};

const normalizeText = (value: unknown): string =>
    typeof value === 'string'
        ? value.trim().replace(/\s+/g, ' ').toLowerCase()
        : '';

/**
 * Produces a privacy-safe SHA-256 digest of normalized text, or `undefined`
 * when the normalized input is empty.
 */
export const hashNormalizedText = (text: string): string | undefined => {
    const normalized = normalizeText(text);
    if (normalized === '') {
        return undefined;
    }
    return `sha256:${sha256Hex(normalized)}`;
};

/**
 * Returns `true` when an element `id` looks framework-generated or volatile.
 */
export const isDynamicId = (id: string): boolean => {
    const trimmed = id.trim();
    if (trimmed === '') {
        return false;
    }
    return DYNAMIC_ID_PATTERNS.some((pattern) => pattern.test(trimmed));
};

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
 * Walks `element` and its ancestors (including Shadow DOM hosts and same-origin
 * iframe hosts) to determine whether the element participates in fixed, sticky,
 * or normal document flow.
 */
export const detectPositionMode = (
    element: Element | null | undefined,
): 'fixed' | 'sticky' | 'static' => {
    if (!element) {
        return 'static';
    }

    let foundSticky = false;
    const visited = new Set<Element>();
    let current: Element | null = element;
    while (current && !visited.has(current)) {
        visited.add(current);
        const view =
            current.ownerDocument?.defaultView ??
            (typeof window !== 'undefined' ? window : null);
        if (view && typeof view.getComputedStyle === 'function') {
            try {
                const position = view.getComputedStyle(current).position;
                if (position === 'fixed') {
                    return 'fixed';
                }
                if (position === 'sticky') {
                    foundSticky = true;
                }
            } catch {
                // Ignore unreadable computed style.
            }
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

    return foundSticky ? 'sticky' : 'static';
};

const collectCleanVisibleText = (root: Node): string => {
    const chunks: string[] = [];
    const walk = (node: Node): void => {
        if (node.nodeType === 3) {
            const text = (node.nodeValue ?? '').trim();
            if (text !== '') {
                chunks.push(text);
            }
            return;
        }
        if (node.nodeType !== 1) {
            return;
        }
        const el = node as Element;
        const tag = el.nodeName.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'noscript') {
            return;
        }
        if (isExcludedPlaybackElement(el)) {
            return;
        }
        for (let i = 0; i < el.childNodes.length; i++) {
            walk(el.childNodes[i]);
        }
    };
    walk(root);
    return chunks.join(' ');
};

const getNormalizedElementLabel = (element: Element): string =>
    normalizeText(getClickedInputLabels(element as HTMLElement));

const findRowOrCardAncestor = (
    element: Element,
    allowGenericContainer = true,
): Element | null => {
    const elementTag = element.nodeName.toLowerCase();
    const elementLabel = getNormalizedElementLabel(element);
    const elementOwnText = normalizeText(collectCleanVisibleText(element));

    let current: Element | null = element.parentElement;
    let fallbackUniqueContainer: Element | null = null;
    let depth = 0;

    while (current && depth < 6) {
        const tag = current.nodeName.toLowerCase();
        if (tag === 'body' || tag === 'html') {
            break;
        }

        const role = (current.getAttribute('role') ?? '').trim().toLowerCase();
        if (
            ROW_CONTAINER_TAGS.has(tag) ||
            ROW_CONTAINER_ROLES.has(role) ||
            current.hasAttribute('data-row-id') ||
            current.hasAttribute('data-item-id')
        ) {
            return current;
        }

        if (
            allowGenericContainer &&
            !fallbackUniqueContainer &&
            !PAGE_BOUNDARY_TAGS.has(tag)
        ) {
            const sameTag = current.getElementsByTagName(elementTag);
            let matchingControls = 0;
            for (let i = 0; i < sameTag.length; i++) {
                const cand = sameTag[i];
                if (isExcludedPlaybackElement(cand)) {
                    continue;
                }
                if (
                    elementLabel === '' ||
                    getNormalizedElementLabel(cand) === elementLabel
                ) {
                    matchingControls += 1;
                    if (matchingControls > 1) {
                        break;
                    }
                }
            }
            if (matchingControls === 1) {
                const containerText = normalizeText(
                    collectCleanVisibleText(current),
                );
                if (containerText !== '' && containerText !== elementOwnText) {
                    fallbackUniqueContainer = current;
                }
            }
        }

        current = current.parentElement;
        depth += 1;
    }

    return fallbackUniqueContainer;
};

/**
 * Computes a privacy-safe SHA-256 hash of the normalized text of `element`'s
 * nearest semantic row/card ancestor, or `undefined` when none applies.
 */
export const computeRowTextHash = (
    element: Element,
    options?: { allowGenericContainer?: boolean },
): string | undefined => {
    const ancestor = findRowOrCardAncestor(
        element,
        options?.allowGenericContainer ?? true,
    );
    if (!ancestor) {
        return undefined;
    }
    return hashNormalizedText(collectCleanVisibleText(ancestor));
};

const getQueryRoot = (element: Element): ParentNode | null => {
    const root =
        typeof element.getRootNode === 'function'
            ? element.getRootNode()
            : element.ownerDocument;
    if (root && typeof (root as ParentNode).querySelectorAll === 'function') {
        return root as ParentNode;
    }
    return element.ownerDocument ?? null;
};

/**
 * Computes `element`'s 0-based index and total count among non-excluded
 * elements in the same root sharing the same tag name and normalized label.
 */
export const computeSiblingPosition = (
    element: Element,
): { siblingIndex: number; siblingTotal: number } => {
    const root = getQueryRoot(element);
    if (!root) {
        return { siblingIndex: 0, siblingTotal: 1 };
    }
    const tag = element.nodeName.toLowerCase();
    const label = getNormalizedElementLabel(element);
    let matches: Element[] = [];
    try {
        matches = Array.from(root.querySelectorAll(tag));
    } catch {
        return { siblingIndex: 0, siblingTotal: 1 };
    }

    const siblings: Element[] = [];
    for (const candidate of matches) {
        if (isExcludedPlaybackElement(candidate)) {
            continue;
        }
        if (label === '' || getNormalizedElementLabel(candidate) === label) {
            siblings.push(candidate);
        }
    }

    const index = siblings.findIndex((candidate) => candidate === element);
    if (index === -1) {
        return { siblingIndex: 0, siblingTotal: Math.max(siblings.length, 1) };
    }
    return { siblingIndex: index, siblingTotal: siblings.length };
};

/**
 * Computes `siblingIndex` and `siblingTotal` for a batch of candidate elements,
 * querying each unique `(root, tag, label)` group only once.
 */
export const computeSiblingPositionMap = (
    candidates: Element[],
): Map<Element, { siblingIndex: number; siblingTotal: number }> => {
    const result = new Map<
        Element,
        { siblingIndex: number; siblingTotal: number }
    >();
    const rootGroups = new Map<ParentNode, Map<string, Element[]>>();

    for (const element of candidates) {
        const root = getQueryRoot(element);
        if (!root) {
            result.set(element, { siblingIndex: 0, siblingTotal: 1 });
            continue;
        }
        const tag = element.nodeName.toLowerCase();
        const label = getNormalizedElementLabel(element);
        const key = `${tag}\0${label}`;

        let byKey = rootGroups.get(root);
        if (!byKey) {
            byKey = new Map();
            rootGroups.set(root, byKey);
        }

        let siblings = byKey.get(key);
        if (!siblings) {
            let matches: Element[] = [];
            try {
                matches = Array.from(root.querySelectorAll(tag));
            } catch {
                matches = [];
            }
            siblings = matches.filter(
                (candidate) =>
                    !isExcludedPlaybackElement(candidate) &&
                    (label === '' ||
                        getNormalizedElementLabel(candidate) === label),
            );
            byKey.set(key, siblings);
        }

        const index = siblings.indexOf(element);
        result.set(element, {
            siblingIndex: index === -1 ? 0 : index,
            siblingTotal: Math.max(siblings.length, 1),
        });
    }

    return result;
};

const getTestIdAttrAndValue = (
    element: Element,
): { attr: string; value: string } | null => {
    for (const attr of TEST_ID_ATTRIBUTES) {
        const value = (element.getAttribute(attr) ?? '').trim();
        if (value !== '') {
            return { attr, value };
        }
    }
    return null;
};

const getNthOfTypeSegment = (element: Element): string => {
    const tag = element.nodeName.toLowerCase();
    const parent = element.parentElement;
    if (!parent) {
        return tag;
    }
    let sameTagCount = 0;
    let index = 0;
    for (let i = 0; i < parent.children.length; i++) {
        const sibling = parent.children[i];
        if (sibling.nodeName.toLowerCase() === tag) {
            sameTagCount += 1;
            if (sibling === element) {
                index = sameTagCount;
            }
        }
    }
    return sameTagCount > 1 && index > 0 ? `${tag}:nth-of-type(${index})` : tag;
};

const isUniqueSelector = (
    root: ParentNode | null,
    selector: string,
    target: Element,
): boolean => {
    if (!root || !selector) {
        return false;
    }
    try {
        const matched = root.querySelectorAll(selector);
        return matched.length === 1 && matched[0] === target;
    } catch {
        return false;
    }
};

/**
 * Builds a purely structural, `CSS.escape()`-safe CSS selector path capped at
 * 1,000 characters (no visible text or PII; safe for Elasticsearch `@KeywordField`).
 * Returns `''` for disconnected elements, Shadow DOM descendants (until shadow-scoped
 * locators are added), or selectors that cannot uniquely identify the element.
 */
export const buildStructuralCssPath = (element: Element): string => {
    if (!element.isConnected) {
        return '';
    }
    if (
        typeof document !== 'undefined' &&
        element.ownerDocument &&
        element.ownerDocument !== document
    ) {
        return '';
    }
    const rawRoot =
        typeof element.getRootNode === 'function'
            ? element.getRootNode()
            : element.ownerDocument;
    if (!rawRoot || rawRoot.nodeType === 11) {
        return '';
    }
    const root = getQueryRoot(element);
    if (!root) {
        return '';
    }

    const segments: string[] = [];
    let current: Element | null = element;

    while (current) {
        const tag = current.nodeName.toLowerCase();
        if (tag === 'html') {
            break;
        }

        const testId = getTestIdAttrAndValue(current);
        const id = (current.id || current.getAttribute('id') || '').trim();
        const role = (current.getAttribute('role') ?? '').trim().toLowerCase();

        if (testId) {
            const anchor = `[${testId.attr}="${escapeCssAttrValue(testId.value)}"]`;
            const candidatePath = [anchor, ...segments].join(' > ');
            if (isUniqueSelector(root, candidatePath, element)) {
                return candidatePath.length <= MAX_STRUCTURAL_PATH_LENGTH
                    ? candidatePath
                    : '';
            }
            segments.unshift(getNthOfTypeSegment(current));
        } else if (id !== '' && !isDynamicId(id)) {
            const anchor = `#${escapeCssIdentifier(id)}`;
            const candidatePath = [anchor, ...segments].join(' > ');
            if (isUniqueSelector(root, candidatePath, element)) {
                return candidatePath.length <= MAX_STRUCTURAL_PATH_LENGTH
                    ? candidatePath
                    : '';
            }
            segments.unshift(getNthOfTypeSegment(current));
        } else if (role === 'dialog') {
            const anchor = `${tag}[role="dialog"]`;
            const candidatePath = [anchor, ...segments].join(' > ');
            if (isUniqueSelector(root, candidatePath, element)) {
                return candidatePath.length <= MAX_STRUCTURAL_PATH_LENGTH
                    ? candidatePath
                    : '';
            }
            segments.unshift(getNthOfTypeSegment(current));
        } else {
            segments.unshift(getNthOfTypeSegment(current));
            if (LANDMARK_TAGS.has(tag)) {
                const candidatePath = segments.join(' > ');
                if (isUniqueSelector(root, candidatePath, element)) {
                    return candidatePath.length <= MAX_STRUCTURAL_PATH_LENGTH
                        ? candidatePath
                        : '';
                }
            }
        }

        if (tag === 'body') {
            break;
        }
        current = current.parentElement;
    }

    const fullPath = segments.join(' > ');
    if (fullPath.length > MAX_STRUCTURAL_PATH_LENGTH) {
        return '';
    }
    return isUniqueSelector(root, fullPath, element) ? fullPath : '';
};

const extractHrefPathname = (element: Element): string | undefined => {
    const rawHref = (element.getAttribute('href') ?? '').trim();
    if (
        rawHref === '' ||
        rawHref === '#' ||
        rawHref === '#!' ||
        /^javascript:/i.test(rawHref)
    ) {
        return undefined;
    }
    try {
        const parsed = new URL(rawHref, 'http://uda.invalid');
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return undefined;
        }
        return `${parsed.pathname}${parsed.hash}`;
    } catch {
        return undefined;
    }
};

/**
 * Builds additive v2 root `objectData.locator` metadata and structural
 * `clickedpath` for a recorded DOM element.
 */
export const buildNodeLocator = (
    element: HTMLElement,
    options: { isPersonal: boolean },
): { locator: RecordedNodeLocator; clickedpath: string } => {
    const clickedpath = buildStructuralCssPath(element);

    const semantic: RecordedNodeLocatorSemantic = {};
    const testId = getTestIdAttrAndValue(element);
    if (testId) {
        semantic.testId = testId.value;
        semantic.testIdAttr = testId.attr;
    }

    const id = (element.id || element.getAttribute('id') || '').trim();
    if (id !== '') {
        if (isDynamicId(id)) {
            semantic.dynamicId = true;
        } else {
            semantic.stableId = id;
        }
    }

    const ariaRole = (element.getAttribute('role') ?? '').trim();
    if (ariaRole !== '') {
        semantic.ariaRole = ariaRole;
    }

    const name = (element.getAttribute('name') ?? '').trim();
    if (name !== '') {
        semantic.name = name;
    }

    const title = (element.getAttribute('title') ?? element.title ?? '').trim();
    if (title !== '') {
        semantic.title = title;
    }

    const hrefPathname = extractHrefPathname(element);
    if (hrefPathname) {
        semantic.hrefPathname = hrefPathname;
    }

    const siblingPosition = computeSiblingPosition(element);
    const context: RecordedNodeLocatorContext = {
        siblingIndex: siblingPosition.siblingIndex,
        siblingTotal: siblingPosition.siblingTotal,
    };
    if (!options.isPersonal) {
        const rowTextHash = computeRowTextHash(element, {
            allowGenericContainer: siblingPosition.siblingTotal > 1,
        });
        if (rowTextHash) {
            context.rowTextHash = rowTextHash;
        }
    }

    const rect =
        typeof element.getBoundingClientRect === 'function'
            ? element.getBoundingClientRect()
            : null;
    const bodyRect =
        typeof document !== 'undefined' &&
        document.body &&
        typeof document.body.getBoundingClientRect === 'function'
            ? document.body.getBoundingClientRect()
            : null;

    const geometry: RecordedNodeLocatorGeometry = {
        positionMode: detectPositionMode(element),
    };
    if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)) {
        geometry.width = rect.width;
        geometry.height = rect.height;
    }
    if (bodyRect && Number.isFinite(bodyRect.width) && bodyRect.width > 0) {
        geometry.bodyRectWidth = bodyRect.width;
    }

    const locator: RecordedNodeLocator = {
        version: 2,
        ...(clickedpath ? { cssPath: clickedpath } : {}),
        ...(Object.keys(semantic).length > 0 ? { semantic } : {}),
        context,
        geometry,
    };

    return { locator, clickedpath };
};

/**
 * Strips privacy-sensitive derived hashes (`locator.context.rowTextHash`) when
 * a recorded step is marked `isPersonal: true` after recording.
 */
export const stripPersonalLocatorFields = (
    objectData: RecordedObjectData | null | undefined,
): void => {
    if (objectData?.locator?.context) {
        delete objectData.locator.context.rowTextHash;
    }
};
