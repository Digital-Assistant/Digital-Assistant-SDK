/**
 * Author: Yureswar Ravuri
 * Type: MAP
 * Objective: Config Objects
 */

import type { SdkEnvironment } from './environment';

export interface CustomConfigPropTypes {
    enableEditClickedName: boolean;
    enableSkipDuringPlay: boolean;
    enableTooltipAddition: boolean;
    enableMultilingual: boolean;
    enablePermissions: boolean;
    permissions: object;
    enableProfanity: boolean;
    enableNodeTypeSelection: boolean;
    enableRecording: boolean;
    enableOverlay: boolean;
    environment: SdkEnvironment;
    enableUdaIcon: boolean;
    udaDivId: string;
    enableForAllDomains: boolean;
    enableSpeechToText: boolean;
    enableSlowReplay: boolean;
    enableCustomIcon: boolean;
    customIcon: string;
    realm: string | undefined;
    udanClient: string; // Host app name and version, sent to the Server as UDAN-Client; empty = not sent
    clientId: string | undefined;
    clientSecret: string | undefined; // Deprecated: optional; sent to the token service only when set
    enableKeycloakSso: boolean; // Run the keycloak-js check-sso in the host page when the SDK starts
    keycloakUrl: string; // Keycloak base URL; empty = build default for the environment
    apiBaseUrl: string; // Backend API base URL (including /api); empty = build default for the environment
    tokenUrl: string; // Token service base URL; empty = build default for the environment
    llmUrl: string; // LLM search base URL; empty = build default for the environment
    enableHidePanelAfterCompletion: boolean;
    enableStatusSelection: boolean;
    enableUDAIconDuringRecording: boolean;
    enableEditingOfRecordings: boolean;
    enableAISearch: boolean;
}

// assigning default values to the default configuration
export const CustomConfig: CustomConfigPropTypes = {
    enableEditClickedName: true, // Flag for editing the clicked element
    enableSkipDuringPlay: true, // Flag for enabling skip functionality
    enableTooltipAddition: true, // Flag for adding custom tooltip information
    enableMultilingual: false, // Flag for enabling multilingual search with speech. Off while translate is being redesigned (Google Translate key removed)
    enableNodeTypeSelection: true, // Flag for enabling node type selection
    enablePermissions: false, // Flag for enabling permissions addition
    permissions: { test: true }, // Object where the permissions can be passed
    enableProfanity: false, // Flag for enabling profanity check
    enableRecording: true, // Flag for enabling recording functionality
    enableOverlay: true, // Flag for enabling overlay functionality or enabling squeeze functionality
    environment: 'PROD', // 'TEST' or 'PROD'; selects the build-default URLs on every request
    enableUdaIcon: true, // Flag for enabling UDA icon
    udaDivId: 'uda-nistapp-logo',
    enableForAllDomains: false, // Flag to enable all the recording to be visible across all domains
    enableSpeechToText: true, // Flag to enable speech to text
    enableSlowReplay: true, // Flag to enable slow playback
    enableCustomIcon: false, // Flag to enable custom icon
    customIcon: 'https://udan.nistapp.com/uda-logo.jpg', // Custom icon URL
    realm: '', // No default: set by the page or the extension (customer realm)
    udanClient: '', // Optional: set by the host app, for example '<app-name>/<version>'
    clientId: '', // No default: set by the page or the extension
    clientSecret: '', // Deprecated and optional: set by the page or the extension; never set at build time
    enableKeycloakSso: false, // Off by default: the SDK does not touch the host page's Keycloak session unless asked
    keycloakUrl: '', // Explicit Keycloak URL override
    apiBaseUrl: '', // Explicit backend API base URL override
    tokenUrl: '', // Explicit token service URL override
    llmUrl: '', // Explicit LLM search URL override
    enableHidePanelAfterCompletion: true, // Flag to enable hiding the panel after completion
    enableStatusSelection: true, // Flag to enable status selection
    enableUDAIconDuringRecording: true, // Flag to enable UDA icon during recording
    enableEditingOfRecordings: true, // Flag to enable editing of recordings
    enableAISearch: false, // Flag to enable AI search
};
