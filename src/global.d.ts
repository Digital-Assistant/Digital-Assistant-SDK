/**
 * Declares the 'domjson' module.
 * This is necessary because the 'domjson' library does not provide its own
 * TypeScript type definitions.
 */
declare module 'domjson';

export interface ClickTrackingEntry {
    element: Node | null;
    id?: number | string;
}

export interface GlobalConfigLike {
    environment?: string;
    enableEditClickedName?: boolean;
    enableSkipDuringPlay?: boolean;
    enableTooltipAddition?: boolean;
    enableMultilingual?: boolean;
    enableProfanity?: boolean;
    enableForAllDomains?: boolean;
    enableRecording?: boolean;
    enableOverlay?: boolean;
    enableUdaIcon?: boolean;
    udaDivId?: string;
    enableSpeechToText?: boolean;
    enableCustomIcon?: boolean;
    customIcon?: string;
    udanClient?: string;
    enableKeycloakSso?: boolean;
    enableHidePanelAfterCompletion?: boolean;
    enableStatusSelection?: boolean;
    enableUDAIconDuringRecording?: boolean;
    enableEditingOfRecordings?: boolean;
    enableAISearch?: boolean;
    enablePermissions?: boolean;
    permissions?: unknown;
    enableNodeTypeSelection?: boolean;
    enableSlowReplay?: boolean;
    realm?: string;
    clientId?: string;
    clientSecret?: string;
    keycloakUrl?: string;
    apiBaseUrl?: string;
    tokenUrl?: string;
    llmUrl?: string;
}

export interface SpecialNodesLike {
    exclude?: { tags?: string[]; [key: string]: unknown };
    ignoreDuringCompare?: { attributes?: string[]; [key: string]: unknown };
    [key: string]: unknown;
}

/**
 * Augments the global Window interface with SDK runtime properties.
 */
declare global {
    interface Window {
        UDAClickObjects: ClickTrackingEntry[];
        UDARemovedClickObjects: unknown[];
        UDAGlobalConfig: GlobalConfigLike | Record<string, unknown>;
        udaSpecialNodes: SpecialNodesLike;
        onDomChange: unknown;
        clickedNode: HTMLElement | null;
        udanSelectedNodes?: unknown[];
        UDAPluginSDK?: unknown;
        chrome?: unknown;
    }
}

export {};
