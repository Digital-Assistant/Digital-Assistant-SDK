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
    [key: string]: unknown;
}
