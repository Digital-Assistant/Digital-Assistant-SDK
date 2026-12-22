/**
 * Tolerant-reader representation of a detected or selected form element inside `objectdata.meta`.
 */
export interface RecordedElementSelection {
    inputElement?: string | string[];
    inputType?: string | string[];
    displayName?: string;
    systemTag?: string;
    [key: string]: unknown;
}

/**
 * Tolerant-reader metadata stored inside `Userclicknodes.objectdata.meta`.
 */
export interface RecordedStepMeta {
    displayText?: string;
    originalLabel?: string;
    locatorVersion?: number;
    tooltipInfo?: string;
    slowPlaybackTime?: number | string;
    skipDuringPlay?: boolean;
    isPersonal?: boolean;
    inputType?: string;
    inputTypeDescription?: string;
    systemDetected?: RecordedElementSelection | null;
    selectedElement?: RecordedElementSelection | null;
    [key: string]: unknown;
}

/**
 * Privacy-safe semantic identifiers captured at root `objectdata.locator.semantic`.
 */
export interface RecordedNodeLocatorSemantic {
    testId?: string;
    testIdAttr?: string;
    stableId?: string;
    dynamicId?: boolean;
    ariaRole?: string;
    name?: string;
    title?: string;
    hrefPathname?: string;
    [key: string]: unknown;
}

/**
 * Privacy-safe ancestor and sibling context captured at root `objectdata.locator.context`.
 * Raw row or container text is never stored; `rowTextHash` holds a SHA-256 hash and is
 * omitted (or stripped) when `meta.isPersonal` is true.
 */
export interface RecordedNodeLocatorContext {
    rowTextHash?: string;
    siblingIndex?: number;
    siblingTotal?: number;
    [key: string]: unknown;
}

/**
 * Layout geometry metadata captured at root `objectdata.locator.geometry`.
 */
export interface RecordedNodeLocatorGeometry {
    positionMode?: 'fixed' | 'sticky' | 'static';
    width?: number;
    height?: number;
    bodyRectWidth?: number;
    [key: string]: unknown;
}

/**
 * Additive v2 locator metadata stored at root `objectdata.locator` (outside `objectdata.node`
 * so older SDK versions never compare unknown keys inside `compareNodes`).
 */
export interface RecordedNodeLocator {
    version?: number;
    cssPath?: string;
    semantic?: RecordedNodeLocatorSemantic;
    context?: RecordedNodeLocatorContext;
    geometry?: RecordedNodeLocatorGeometry;
    [key: string]: unknown;
}

/**
 * Tolerant-reader representation of a serialized DOM node stored inside `objectdata.node`.
 */
export interface SerializedDomNode {
    nodeName?: string;
    className?: string;
    outerHTML?: string;
    nodeInfo?: Record<string, unknown>;
    offset?: { x?: number; y?: number; [key: string]: unknown };
    childNodes?: SerializedDomNode[];
    attributes?: Record<string, unknown>;
    [key: string]: unknown;
}

/**
 * Tolerant-reader model for parsed `Userclicknodes.objectdata` JSON payloads.
 * All fields are optional and unknown properties are preserved via the index signature
 * so Server or future SDK additions never throw or fail deserialization.
 */
export interface RecordedObjectData {
    node?: SerializedDomNode;
    meta?: RecordedStepMeta | null;
    offset?: { x?: number; y?: number; [key: string]: unknown };
    locator?: RecordedNodeLocator | null;
    [key: string]: unknown;
}
