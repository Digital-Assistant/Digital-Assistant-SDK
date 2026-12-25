# Digital Assistant Core SDK Usage Guide

This SDK provides a framework-agnostic interface to the Digital Assistant functionality with centralized state management.

## Installation

```bash
npm install @udan/digital-assistant-sdk
```

This installs the `latest` release. Pin an exact version in production. Versions with `-dev.` in the name are
prereleases under the `dev` tag, made for Client TEST builds; do not use them in a host app.

## Runtime configuration and environments

One SDK build serves both backends, TEST and PROD. The SDK picks the environment
**on every request** from `UDAGlobalConfig.environment` (`'PROD'` when unset), so
switching it takes effect on the next API call. The SDK reads the config from
`globalThis`, so the same rules apply on a page and in a browser-extension
background service worker (which has no `window`).

The host configures the SDK by calling `UDAPluginSDK({...})` (the same function as
the exported `AppConfig`). It copies the known keys into `UDAGlobalConfig`, ignores
unknown keys, warns and keeps the old value when a value has the wrong type, and
fires a `UDAConfigUpdated` event on `window`.

### Runtime keys

| Key | Type | Default | Meaning |
|---|---|---|---|
| `environment` | `'TEST' \| 'PROD'` | `'PROD'` | Selects the build-default URLs. Case-insensitive; any other value logs a warning and uses `PROD` |
| `apiBaseUrl` | string | `''` | Backend API base URL, including `/api` |
| `tokenUrl` | string | `''` | Token service base URL (token requests and remote error logging), with a trailing slash |
| `llmUrl` | string | `''` | Base URL of the external LLM search endpoint (used when `enableAISearch` is on), with or without a trailing slash |
| `enableAISearch` | boolean | `false` | Send searches to the external LLM search endpoint; see [AI search](#ai-search) |
| `keycloakUrl` | string | `''` | Keycloak server base URL |
| `realm` | string | none (required) | Keycloak realm of the customer. Always sent to the backend as the `UDAN-Realm` header. There is no default realm |
| `clientId` | string | none (required) | Keycloak client ID of the customer |
| `udanClient` | string | `''` | Name and version of the host app, for example `my-app/1.2.0`. Sent to the backend as the `UDAN-Client` header; not sent when empty |
| `clientSecret` | string | none (optional, deprecated) | Keycloak client secret of the customer. Sent to the token service only when set; see the note below |
| `enableKeycloakSso` | boolean | `false` | Run the keycloak-js `check-sso` in the host page when `DigitalAssistantCore` is created (needs a Keycloak URL). Off by default; never runs when the host passed a token with `setAuthToken` |

`realm` and `clientId` have no defaults. While one of them is missing or empty, every SDK request is rejected with `UDA is not configured: <missing keys> required`, and no call reaches the backend. `clientSecret` is not required.

There is no default realm or client ID. If one is missing, the SDK logs
a `UDAConfigurationError` naming the missing keys and sends no request; the backend
answers `400` to a request without `UDAN-Realm`.
A backend that enforces this (the Server since its `RequireRealmFilter`) also rejects older SDKs and
store builds that sent no realm header for the default realm: SDK 0.11.0 and earlier, and Client
builds on them, stop working against it. Release the Client on the new SDK before such a backend
is deployed. The browser must also be allowed to send the `udan-realm` header (backend CORS, see the Server README).

Feature flags (`enableRecording`, `enableOverlay`, `enableAISearch`, `udaDivId`, ...) are
listed in `CustomConfig` (`src/config/CustomConfig.ts`).

### Client identity headers

Each backend request says which SDK and host app sent it:

- `UDAN-SDK-Version`: the version of this SDK. It is always sent.
- `UDAN-Client`: the value of `udanClient`. It is sent only when the host sets it.

Both go only to the backend: a relative path, or a URL under the API base URL. The token, LLM search,
profanity check, translation and Keycloak hosts do not get them. The backend CORS configuration must
allow both headers. `X-SDK-Client` is no longer sent.

### AI search

AI search is off by default. Turn it on per page:

```js
UDAPluginSDK({ enableAISearch: true, llmUrl: 'https://<llm-host>' });
```

- **Address.** `llmUrl` wins. Without it, the build default for the current `environment` applies
  (`llmProdUrl` or `llmTestUrl`, set when the SDK is built).
- **Slashes.** The SDK joins the address and the search path with exactly one `/`, so a trailing
  slash on the address is optional.
- **No address.** If AI search is on and both are empty, the SDK logs one console warning per page
  load. It then uses the standard search on the backend API base URL: `search/all`, or
  `search/withPermissions` when the search has `additionalParams`, so the permission filter stays.
- **What is sent.** The search text and the request's parameters go to the external LLM search
  endpoint, with the `UDAN-Realm` header and the bearer token. It does not get the
  [client identity headers](#client-identity-headers), unless `llmUrl` is under the API base URL.
  Set `llmUrl` only to a server you trust with them.
- **Filling fields.** During playback, the SDK fills a recorded field from the search result only when
  the endpoint marks its value as found and the value is not empty. Otherwise normal playback applies.
  Inputs with no `type`, or `text`, `email`, `tel`, `number`, `search` or `url`, are filled and wait
  for the user to click Next. A `<select>` with a matching option advances by itself.

### Precedence

For each URL, the first non-empty value wins:

1. For backend API calls only: a base URL fixed on the client, `new ApiClient({ baseURL })` or
   `apiClient.updateBaseURL(url)` (`updateBaseURL('')` returns to runtime resolution).
2. The explicit page key (`apiBaseUrl`, `tokenUrl`, `llmUrl`, `keycloakUrl`).
3. The build default for the current `environment` (public URLs baked in at release time).

A page that passes nothing uses the PROD defaults.

### Host page: script tags

1. Load the headers script as the first script in `<head>`:

    ```html
    <script src="https://<sdk-cdn-host>/dist/assets/UDAHeaders.js"></script>
    ```

2. Load the SDK at the bottom of the page and configure it **in `onload`**. The SDK
   sets `UDAGlobalConfig` when it loads, which replaces anything set earlier, so call
   `UDAPluginSDK` only after the script has loaded:

    ```html
    <script type="text/javascript">
        (function () {
            var uda = document.createElement('script');
            uda.type = 'text/javascript';
            uda.src = 'https://<sdk-cdn-host>/dist/assets/UDALoad.js';
            uda.onload = function () {
                if (typeof UDAAuthDataConfig !== 'undefined') {
                    UDAAuthDataConfig({
                        id: '<unique-user-id>', // unique reference id of the user
                        email: 'user@example.com', // optional
                    });
                    UDAPluginSDK({
                        environment: 'PROD', // or 'TEST'
                        // Optional overrides; leave out to use the build defaults
                        // apiBaseUrl: 'https://<backend-host>/api',
                        // tokenUrl: 'https://<token-host>/',
                        // llmUrl: 'https://<llm-host>/', // used only with enableAISearch: true
                        // keycloakUrl: 'https://<keycloak-host>/',
                        realm: '<realm-name>',
                        clientId: '<client-id>',
                        // clientSecret: '<client-secret>', // optional and deprecated, see the note below
                        enableRecording: true,
                        enableOverlay: true,
                        enableUdaIcon: true,
                        udaDivId: '<id-of-the-element-that-opens-the-panel>',
                    });
                }
            };
            document.body.appendChild(uda);
        })();
    </script>
    ```

In the Chrome extension, the content script announces the SDK with a `UDASdkReady` window event. A host page that talks to the extension must call `UDAAuthDataConfig` and `UDAPluginSDK` after that event, not before: earlier calls reach a copy of the SDK that the extension replaces later, and are lost.

```js
function configure() {
    UDAAuthDataConfig({ id: '<unique-user-id>' });
    UDAPluginSDK({ realm: '<realm-name>', clientId: '<client-id>' /* , clientSecret (optional, deprecated), see the note below */ });
}
if (window.UDASdkIsReady) {
    configure(); // the event already fired
} else {
    window.addEventListener('UDASdkReady', function (e) {
        // e.detail = { environment: 'TEST' | 'PROD', source: 'page' | 'override' | 'install-type' | 'default' }
        configure();
    }, { once: true });
}
```

`UDASdkIsReady` is `true` after the event. The extension picks TEST or PROD itself (unpacked install = TEST, otherwise PROD, or the options page); a page only passes `environment` to force one. When the page loads the SDK from a CDN script instead of the extension, there is no event and the `onload` pattern above applies.

A runnable example is in [`sample/index.html`](sample/index.html).

**Note on the client secret.** `clientSecret` is optional and deprecated. When it is set, the SDK sends it in the token request body and logs one console warning; when it is not set, the body has no `clientSecret` field. Everything in a page is public (anyone who opens the page source can read it), so a deployment that still needs the secret for the token request is a known weakness that is being replaced by a sign-in without a secret. Pass no other secrets (API keys) to `UDAPluginSDK`.

### npm / bundler

```typescript
import { AppConfig } from '@udan/digital-assistant-sdk';

// Importing the package sets UDAGlobalConfig and UDAPluginSDK on globalThis.
AppConfig({ environment: 'TEST' });
```

## Browser and screen checks only

`@udan/digital-assistant-sdk/browser-env` is a small entry point for code that needs only these checks, such as
an extension content script. It does not load the rest of the SDK and sets nothing on `globalThis`.

```typescript
import {
    checkBrowser,
    checkScreenSize,
    getBrowserVar,
} from '@udan/digital-assistant-sdk/browser-env';

const { enableUDAPlugin } = checkBrowser();
const { enablePluginForScreen, reason } = checkScreenSize();
const browserVar = getBrowserVar(); // the extension API namespace, else the detected browser
```

It also exports the types `CheckScreenSizeResult`, `CheckScreenSizeOptions`, `ScreenResolutionInfo` and
`ScreenWindow`. `checkScreenSize` takes the same arguments and returns the same result as in the main entry.

It differs from the main entry in one way: it sends nothing to the remote error log (`logging/error`). The entry only
calls `console.error`, and the production build removes `console` calls. Read `reason` in the result to see why a
check failed. An error that your `onAlert` callback throws is caught and, in the production build, not reported:
handle it in the callback.

## Framework-Agnostic Usage

### Basic Usage

```typescript
import DigitalAssistantCore, { setIsRecording, setUserData } from '@udan/digital-assistant-sdk';

// Get current state
const currentState = DigitalAssistantCore.getState();
console.log('Current recording state:', currentState.recording.isRecording);

// Subscribe to state changes
const unsubscribe = DigitalAssistantCore.subscribe((state) => {
    console.log('Recording state changed:', state.recording.isRecording);
});

// Dispatch actions
DigitalAssistantCore.dispatch(setIsRecording(true));
DigitalAssistantCore.dispatch(setUserData({ id: '123', name: 'John Doe' }));

// Clean up subscription when done
unsubscribe();
```

### Available State Slices

- **`user`**: User authentication and session data
- **`recording`**: Recording controls and playback state
- **`flow`**: Search results and pagination
- **`editableStepForm`**: Step editing form, draft changes and validation state
- **`validation`**: Validation workflow state
- **`notification`**: Notification state

> [!WARNING]
> `editingSlice`, `editingReducer` and the `EditingStepState` type are deprecated. The store does not mount them,
> so `getState().editing` does not exist. Use `editableStepFormSlice` and the `editableStepForm` state instead.
> The old exports stay in the public API for now. Their `@deprecated` tags show in your editor.

## React Integration

### 1. Setup Provider

Wrap your app with the DigitalAssistantProvider:

```typescript
import React from 'react';
import { DigitalAssistantProvider } from '@udan/digital-assistant-sdk/react';
import YourApp from './YourApp';

function App() {
    return (
        <DigitalAssistantProvider>
            <YourApp />
        </DigitalAssistantProvider>
    );
}

export default App;
```

### 2. Use in Components

```typescript
import React from 'react';
import { 
    useAppSelector, 
    useAppDispatch, 
    setIsRecording,
    setSearchKeyword,
    setUserData 
} from '@udan/digital-assistant-sdk/react';

function MyComponent() {
    const dispatch = useAppDispatch();
    
    // Select state from different slices
    const isRecording = useAppSelector(state => state.recording.isRecording);
    const searchKeyword = useAppSelector(state => state.flow.searchKeyword);
    const userData = useAppSelector(state => state.user.userData);
    
    const handleStartRecording = () => {
        dispatch(setIsRecording(true));
    };
    
    const handleSearch = (keyword: string) => {
        dispatch(setSearchKeyword(keyword));
    };
    
    return (
        <div>
            <p>Recording: {isRecording ? 'ON' : 'OFF'}</p>
            <button onClick={handleStartRecording}>Start Recording</button>
            <input 
                value={searchKeyword} 
                onChange={(e) => handleSearch(e.target.value)} 
                placeholder="Search..."
            />
        </div>
    );
}
```

## Vue.js Integration

```javascript
import { createApp } from 'vue';
import DigitalAssistantCore, { setIsRecording } from '@udan/digital-assistant-sdk';

const app = createApp({
    data() {
        return {
            isRecording: false
        };
    },
    mounted() {
        // Subscribe to state changes
        this.unsubscribe = DigitalAssistantCore.subscribe((state) => {
            this.isRecording = state.recording.isRecording;
        });
    },
    beforeUnmount() {
        if (this.unsubscribe) {
            this.unsubscribe();
        }
    },
    methods: {
        startRecording() {
            DigitalAssistantCore.dispatch(setIsRecording(true));
        }
    }
});
```

## Angular Integration

```typescript
import { Component, OnDestroy, OnInit } from '@angular/core';
import DigitalAssistantCore, { setIsRecording, RootState } from '@udan/digital-assistant-sdk';

@Component({
    selector: 'app-recording',
    template: `
        <div>
            <p>Recording: {{ isRecording ? 'ON' : 'OFF' }}</p>
            <button (click)="startRecording()">Start Recording</button>
        </div>
    `
})
export class RecordingComponent implements OnInit, OnDestroy {
    isRecording = false;
    private unsubscribe?: () => void;
    
    ngOnInit() {
        this.unsubscribe = DigitalAssistantCore.subscribe((state: RootState) => {
            this.isRecording = state.recording.isRecording;
        });
    }
    
    ngOnDestroy() {
        if (this.unsubscribe) {
            this.unsubscribe();
        }
    }
    
    startRecording() {
        DigitalAssistantCore.dispatch(setIsRecording(true));
    }
}
```

## Available Actions

### User Actions

- `setUserData(userData)`
- `setAuthenticated(boolean)`
- `setKeycloakSessionData(data)`
- `setUserSessionData(data)`
- `setUserSessionId(id)`
- `clearUserData()`

### Recording Actions

- `setIsRecording(boolean)`
- `setIsPlaying(string)`
- `setManualPlay(string)`
- `setPlayDelay(string)`
- `setRecSequenceData(array)`
- `addRecSequenceData(item)`
- `setSelectedRecordingDetails(details)`
- `setShowRecord(boolean)`
- `setShowLoader(boolean)`
- `resetRecordingState()`

### Flow Actions

- `setSearchKeyword(keyword)`
- `setSearchResults(results)`
- `appendSearchResults(results)`
- `setPage(number)`
- `incrementPage()`
- `setHasMorePages(boolean)`
- `setReFetchSearch(string)`
- `setShowSearch(boolean)`
- `setRecordSequenceDetailsVisibility(boolean)`
- `resetFlowState()`

### Editing Actions

> [!WARNING]
> These actions come from the deprecated `editingSlice`. New code uses the `editableStepFormSlice` actions:
> `startStepEditing` replaces `startEditingStep`, and `cancelStepEditing` replaces `cancelEditingStep`.
> `startValidation` and `markValidationCompleted` exist in both slices.
> `commitValidatedChanges` requires an active `currentEditingIndex` and returns an error when no step is being edited.

- `startEditingStep({ recordingId, editingStepId, editingStepData })` (deprecated)
- `cancelEditingStep()` (deprecated)
- `startValidation()`
- `markValidationCompleted()`
- `resetValidationState()`

### Validation Actions

- `startGlobalValidation(recordingId)`
- `markGlobalValidationCompleted()`
- `resetValidationState()`

## API Client Usage

The SDK includes a central API client with automatic JWT authentication for making HTTP requests.

### Basic API Client Usage

```typescript
import DigitalAssistantCore, { apiClient } from '@udan/digital-assistant-sdk';

// Option 1: Using the SDK instance
const client = DigitalAssistantCore.getApiClient();

// Option 2: Direct import
import { apiClient } from '@udan/digital-assistant-sdk';

// Make authenticated requests
try {
    const response = await apiClient.get('/api/user/profile');
    console.log('User profile:', response.data);
} catch (error) {
    console.error('API Error:', error.message);
}
```

### Available HTTP Methods

```typescript
// GET request
const getResponse = await apiClient.get<UserProfile>('/api/user/123');

// POST request  
const postResponse = await apiClient.post<CreateUserResponse>('/api/users', {
    name: 'John Doe',
    email: 'john@example.com'
});

// PUT request
const putResponse = await apiClient.put<UpdateUserResponse>('/api/users/123', {
    name: 'Jane Doe'
});

// PATCH request
const patchResponse = await apiClient.patch<User>('/api/users/123', {
    status: 'active'
});

// DELETE request
const deleteResponse = await apiClient.delete('/api/users/123');
```

### Custom API Client Configuration

```typescript
import { ApiClient } from '@udan/digital-assistant-sdk';

// Create custom client with configuration
const customClient = new ApiClient({
    baseURL: 'https://api.example.com',
    timeout: 60000,
    additionalHeaders: {
        'X-Custom-Header': 'value',
        'X-App-Version': '1.0.0'
    }
});

// Update configuration after creation. A fixed base URL wins over the runtime
// environment; updateBaseURL('') returns to per-request resolution.
customClient.updateBaseURL('https://new-api.example.com');
customClient.updateHeaders({ 'X-New-Header': 'new-value' });
```

### Authentication Token Management

The API client automatically:

- Attaches `Authorization: Bearer <token>` header to all requests
- Prioritizes tokens in this order:
  1. the token the host passed with `setAuthToken` (see below), while it is valid
  2. `keycloakSessionData.token` in the Redux store's user state
  3. `userSessionData.authData.token`
  4. `userData.token`

```typescript
import { setKeycloakSessionData } from '@udan/digital-assistant-sdk';

// Set authentication data - API client will automatically use it
DigitalAssistantCore.dispatch(setKeycloakSessionData({
    token: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...',
    refreshToken: 'refresh-token-here',
    userInfo: { id: '123', email: 'user@example.com' }
}));

// All subsequent API calls will be authenticated
const userProfile = await apiClient.get('/api/user/profile');
```

#### Host-provided token

An embedding host (for example the extension's background worker) that runs its own sign-in hands the access token to the SDK. The SDK keeps it in memory only and never persists it.

```typescript
import {
    setAuthToken,
    setAuthTokenRenewer,
    clearAuthToken,
    getAuthToken,
} from '@udan/digital-assistant-sdk';

setAuthToken({
    token: accessToken,
    expiresAt: Date.now() + expiresInSeconds * 1000, // epoch milliseconds
    authsource: 'keycloak',
    sub: subjectFromToken,
});

// Optional: let the SDK ask for a new token when a request finds the old one expired
setAuthTokenRenewer(async () => {
    const next = await signInAgainOrRefresh(); // host code
    return next ? { token: next.accessToken, expiresAt: next.expiresAt, sub: next.sub } : null;
});

clearAuthToken(); // on sign-out: forgets the token and the renewer
```

- A host renews the token either by calling `setAuthToken` again before `expiresAt`, or with the renewer above. A token within 10 seconds of `expiresAt` counts as expired. The renewer runs once for concurrent requests; if it returns nothing or fails, the request goes out without the host token (and the store tokens apply).
- `expiresAt` is optional; without it the token is sent until the host replaces or clears it.
- `setAuthToken` throws `TypeError` for an empty token or a non-numeric `expiresAt`.
- `getAuthToken()` returns the stored object (expired or not), or `null`.
- `realm` and `clientId` are still required on every request; the token only replaces the bearer.
- The automatic `check-sso` is skipped when a host token was set before `DigitalAssistantCore` is created. Leave `enableKeycloakSso` off in a host that passes tokens.

### Error Handling

```typescript
import { ApiError } from '@udan/digital-assistant-sdk';

try {
    const response = await apiClient.get('/api/protected-resource');
    return response.data;
} catch (error) {
    const apiError = error as ApiError;
    
    switch (apiError.status) {
        case 401:
            console.log('User needs to re-authenticate');
            // Handle token refresh or redirect to login
            break;
        case 403:
            console.log('User lacks permissions');
            break;
        case 404:
            console.log('Resource not found');
            break;
        default:
            console.error('API Error:', apiError.message);
    }
}
```

When the backend answers with Problem Details (RFC 9457, `application/problem+json`), the error also
has `problem`, with `type`, `title`, `status`, `detail` and any further members. `message`, `status`,
`code` and `data` stay as they were.

### Custom Events

The API client dispatches these events on `document`. They do not bubble, so listen on `document`,
not on `window`. Add the listeners before the first API call: the last two fire only once.

| Event | `event.detail` | When |
|---|---|---|
| `UDAGetNewToken` | `{ data, source, timestamp }` | A request got `401` |
| `UDAClientUnsupported` (`UDA_CLIENT_UNSUPPORTED_EVENT`) | `{ minVersion?, upgradeUrl? }` | The backend no longer supports this SDK version. Once per page load |
| `UDADeprecationNotice` (`UDA_DEPRECATION_NOTICE_EVENT`) | `{ deprecation?, sunset?, link? }` | A backend response has a `Deprecation` or `Sunset` header. Once per page load |

```typescript
import {
    UDA_CLIENT_UNSUPPORTED_EVENT,
    UDA_DEPRECATION_NOTICE_EVENT,
} from '@udan/digital-assistant-sdk';

document.addEventListener(UDA_CLIENT_UNSUPPORTED_EVENT, (event) => {
    const { minVersion, upgradeUrl } = (event as CustomEvent).detail;
    // Tell the user to upgrade
});

document.addEventListener(UDA_DEPRECATION_NOTICE_EVENT, (event) => {
    const { deprecation, sunset, link } = (event as CustomEvent).detail;
    // Plan the upgrade; sunset is when the old path stops working
});
```

- **Refused SDK version.** The SDK knows the refusal by a problem `type` that ends in
  `client-version-unsupported`. After it, the SDK sends no more requests to that backend until the
  page reloads. Each later call rejects at once with the same `ApiError`. Requests to other hosts
  still go out.
- **Deprecation.** `deprecation` and `sunset` are the header values as received. `link` is the target
  of the `Link` header with `rel="deprecation"` or `rel="sunset"`. The SDK also logs one console
  warning, which production builds keep. A browser shows these headers across origins only when the
  backend CORS configuration exposes them.
- **Background service worker.** A worker has no `document`, so neither event fires there. Read
  `error.problem` from the rejected call instead.

### Advanced Usage

```typescript
import { apiClient } from '@udan/digital-assistant-sdk';

// Access underlying Axios instance for advanced usage
const axiosInstance = apiClient.getAxiosInstance();

// Add custom interceptors
axiosInstance.interceptors.request.use((config) => {
    // Custom request logic
    config.metadata = { startTime: Date.now() };
    return config;
});

// Get current configuration
const config = apiClient.getConfig();
console.log('Current timeout:', config.timeout);
```

### Framework-Specific Examples

#### React Hook for API Calls

```typescript
import { useState, useEffect } from 'react';
import { apiClient, ApiError } from '@udan/digital-assistant-sdk';

function useApiData<T>(url: string) {
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<ApiError | null>(null);

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                const response = await apiClient.get<T>(url);
                setData(response.data);
            } catch (err) {
                setError(err as ApiError);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [url]);

    return { data, loading, error };
}

// Usage in component
function UserProfile({ userId }: { userId: string }) {
    const { data: user, loading, error } = useApiData<User>(`/api/users/${userId}`);
    
    if (loading) return <div>Loading...</div>;
    if (error) return <div>Error: {error.message}</div>;
    
    return <div>Welcome, {user?.name}!</div>;
}
```

#### Vue Composition API

```typescript
import { ref, onMounted } from 'vue';
import { apiClient } from '@udan/digital-assistant-sdk';

export function useApiData<T>(url: string) {
    const data = ref<T | null>(null);
    const loading = ref(true);
    const error = ref<string | null>(null);

    const fetchData = async () => {
        try {
            loading.value = true;
            const response = await apiClient.get<T>(url);
            data.value = response.data;
        } catch (err: any) {
            error.value = err.message;
        } finally {
            loading.value = false;
        }
    };

    onMounted(fetchData);

    return { data, loading, error, refetch: fetchData };
}
```

## TypeScript Support

The SDK provides full TypeScript support with proper type definitions:

```typescript
import type { 
    RootState, 
    ApiResponse, 
    ApiError, 
    ApiClientConfig 
} from '@udan/digital-assistant-sdk';

// Type-safe state access
const state: RootState = DigitalAssistantCore.getState();
const isRecording: boolean = state.recording.isRecording;

// Type-safe API responses
interface UserProfile {
    id: string;
    name: string;
    email: string;
}

const response: ApiResponse<UserProfile> = await apiClient.get('/api/user/profile');
const user: UserProfile = response.data;
```

### Tolerant-reader Server models

The SDK exports OpenAPI-aligned models in `src/models/RecordingModels.ts` and `src/models/RecordedObjectData.ts`:
`SequenceList`, `UserClickNode`, `SequenceVote`, `ClickTrackRequest`, `StatusRecord`, `FinalSaveSequenceResult`, and
`RecordedObjectData`.

Every field on these interfaces is optional, and each type carries `[key: string]: unknown`. A newer Server can add
new properties or omit optional ones without breaking older SDK consumers.

```typescript
import type { SequenceList, UserClickNode, RecordedObjectData } from '@udan/digital-assistant-sdk';

const sequence: SequenceList = {
    name: 'Checkout flow',
    userclicknodesSet: [] as UserClickNode[],
};
```

### Type changes since 0.15.0

Several public functions now return and accept real types where 0.15.0 used `any`. These are type-level changes: the
functions send and return the same data. A TypeScript host app that pins 0.15.0
can fail to compile after it bumps the SDK. A JavaScript host app is not affected.
The full list is the diff of `etc/digital-assistant-sdk.api.md` between `v0.15.0` and the new version.

| Export | In 0.15.0 | Now |
|---|---|---|
| `fetchSearchResults` | `Promise<any>` | `Promise<SequenceList[]>` |
| `fetchRecord` | `Promise<any>` | `Promise<SequenceList>` |
| `fetchStatuses` | `Promise<any>` | `Promise<StatusRecord[]>` |
| `deleteRecording` | `(request: any) => Promise<any>` | `<T extends SequenceList>(request: T) => Promise<SequenceList>` |
| `finalSaveSequence` | `any` request and result | `SequenceList` request, `FinalSaveSequenceResult` result |
| `addRecSequenceData` | action payload `any` | action payload `UserClickNode` |
| `setSearchResults`, `appendSearchResults` | payload `any[]` | payload `SequenceList[]` |

The usual compile error is a list or state typed with your own interface that requires fields `SequenceList` does not
declare. For example, `Property 'status' is missing in type 'SequenceList'` when `setState` receives search results.

To fix it, type the data with `SequenceList`, or with a structural type whose fields are all optional. Every field on
`SequenceList` is optional and the type carries `[key: string]: unknown`, so a type such as `{ id?: number | string;
name?: string | null; [key: string]: unknown }` accepts both `SequenceList` and the `any` of 0.15.0. Do not add a field
such as `status` to your own type unless the Server sends it.

Runtime behaviour for public helpers stays compatible with 0.15.0: `inArray` and `removeFromArray` still support
values that expose `includes` (and `indexOf`/`splice` for removal), including strings and array-likes.
