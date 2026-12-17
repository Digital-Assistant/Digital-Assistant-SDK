/**
 * User authentication and session management utilities
 * This barrel file exports all user-related functions for easy importing
 *
 * These utilities are platform-agnostic and work in:
 * - Browser extensions
 * - Standalone web applications
 * - Node.js environments (where applicable)
 */

export { UDAGetSessionKey } from './UDAGetSessionKey';
export { UDABindAuthenticatedAccount } from './UDABindAuthenticatedAccount';
export {
    UDASendSessionData,
    UDASendSessionDataToBackground,
} from './UDASendSessionData';
export { UDABindAccount } from './UDABindAccount';
export { UDADigestMessage } from './UDADigestMessage';
export { AuthConfig } from './UserAuthConfig';
export type { AuthConfigPropTypes } from './UserAuthConfig';
export { AuthDataConfig } from './AuthDataConfig';
export { keyCloakStore } from './KeycloakStore';
