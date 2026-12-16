import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startFixtureServer } from './fixture-server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_ESM = path.join(ROOT_DIR, 'dist/index.esm.mjs');

async function loadPlaywrightCore() {
    if (process.env.PLAYWRIGHT_CORE_PATH) {
        const req = createRequire(import.meta.url);
        return req(process.env.PLAYWRIGHT_CORE_PATH);
    }
    try {
        return await import('playwright-core');
    } catch {
        const siblingPath = path.resolve(
            ROOT_DIR,
            '../Digital_Assistant_Client/node_modules/playwright-core',
        );
        if (fs.existsSync(siblingPath)) {
            const req = createRequire(import.meta.url);
            return req(siblingPath);
        }
        throw new Error(
            'playwright-core is not installed. Run `npm install --no-save playwright-core@1.63.0` or ensure ../Digital_Assistant_Client/node_modules/playwright-core exists.',
        );
    }
}

function assertDistBuilt() {
    assert.ok(
        fs.existsSync(DIST_ESM),
        `Built SDK bundle missing at ${DIST_ESM}. Run \`npm run build\` first.`,
    );
}

async function setupSdkPage(browser, fixture, contextOptions = {}) {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => {
        pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
        if (msg.type() === 'error') {
            consoleErrors.push(msg.text());
        }
    });

    await page.goto(`${fixture.baseUrl}/index.html`, {
        waitUntil: 'domcontentloaded',
    });

    await page.evaluate(async (apiBaseUrl) => {
        const sdk = await import('/dist/index.esm.mjs');
        window.__sdk = sdk;
        sdk.AppConfig({
            environment: 'TEST',
            apiBaseUrl,
            realm: 'UDAN',
            clientId: 'udan-sdk-browser-test',
            enableOverlay: true,
            enableNodeTypeSelection: true,
        });
        sdk.setAuthToken({
            token: 'test-browser-jwt-token',
            expiresAt: Date.now() + 60_000,
            sub: 'browser-test-user',
        });
        sdk.store.dispatch(
            sdk.userSlice.actions.setUserSessionData({
                authData: {
                    id: 'browser-session-user',
                    token: 'test-browser-jwt-token',
                },
                sessionKey: 'mockSessionKey123456',
            }),
        );
        window.__core = new sdk.DigitalAssistantCore(
            new sdk.DigitalAssistantConfiguration({
                multilingual: {
                    translate: { provider: '', apikey: '', apiurl: '' },
                },
            }),
        );
    }, fixture.apiBaseUrl);

    return { context, page, pageErrors, consoleErrors };
}

test('Real-browser SDK integration suite (Playwright Chromium)', async (t) => {
    assertDistBuilt();
    const { chromium } = await loadPlaywrightCore();
    const fixture = await startFixtureServer();
    const browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    t.after(async () => {
        await browser.close();
        await fixture.close();
    });

    await t.test(
        '1. Initializes built dist/ bundle with zero unhandled errors',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const globals = await page.evaluate(() => ({
                    hasCore: Boolean(window.__core),
                    hasPluginSdk: typeof globalThis.UDAPluginSDK === 'function',
                    realm: globalThis.UDAGlobalConfig?.realm,
                    apiBaseUrl: globalThis.UDAGlobalConfig?.apiBaseUrl,
                    hasStoreState: Boolean(window.__core.getState()),
                }));

                assert.equal(globals.hasCore, true);
                assert.equal(globals.hasPluginSdk, true);
                assert.equal(globals.realm, 'UDAN');
                assert.equal(globals.apiBaseUrl, fixture.apiBaseUrl);
                assert.equal(globals.hasStoreState, true);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '2. Captures clicks across normal DOM, MutationObserver dynamic nodes, and Shadow DOM',
        async () => {
            fixture.resetRequests();
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.CONFIG.indexInterval = 50;
                    sdk.CONFIG.lastClickedTime = null;
                    sdk.initializeDomChanges();
                    await sdk.startRecording();
                });

                await page.click('#username-input');
                await page.waitForFunction(
                    () =>
                        window.__sdk.store.getState().recording.recSequenceData
                            .length >= 1,
                );

                await page.evaluate(() => {
                    window.__sdk.CONFIG.lastClickedTime = null;
                });

                await page.click('#spawn-dynamic-btn');
                await page.waitForSelector('#dynamic-action-btn');
                await page.waitForFunction(() =>
                    Boolean(
                        document.getElementById('dynamic-action-btn')
                            ?.addedClickRecord,
                    ),
                );

                await page.evaluate(() => {
                    window.__sdk.CONFIG.lastClickedTime = null;
                });
                await page.click('#dynamic-action-btn');
                await page.waitForFunction(
                    () =>
                        window.__sdk.store.getState().recording.recSequenceData
                            .length >= 2,
                );

                await page.evaluate(() => {
                    const sdk = window.__sdk;
                    sdk.CONFIG.lastClickedTime = null;
                    const shadowHost = document.getElementById('shadow-host');
                    const shadowBtn =
                        shadowHost.shadowRoot.getElementById('shadow-btn');
                    sdk.addClickToNode(shadowBtn);
                });
                await page.click('#shadow-host >>> #shadow-btn');
                await page.waitForFunction(
                    () =>
                        window.__sdk.store.getState().recording.recSequenceData
                            .length >= 3,
                );

                const savedResult = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    const recData =
                        sdk.store.getState().recording.recSequenceData;
                    const res = await sdk.finalSaveSequence(
                        {
                            name: 'Playwright Recorded Flow',
                            domain: window.location.host,
                        },
                        recData,
                    );
                    sdk.cancelRecording();
                    sdk.observer.disconnect();
                    return {
                        recordedCount: recData.length,
                        names: recData.map((r) => r.clickednodename),
                        sequenceId: res.response?.id,
                        savedNodesCount: res.updatedRecordData.length,
                    };
                });

                assert.equal(savedResult.recordedCount, 3);
                assert.equal(savedResult.sequenceId, 201);
                assert.equal(savedResult.savedNodesCount, 3);
                assert.ok(
                    savedResult.names.some((n) =>
                        n.toLowerCase().includes('username'),
                    ),
                );
                assert.ok(
                    savedResult.names.some((n) => n.includes('Dynamic Action')),
                );
                assert.ok(
                    savedResult.names.some((n) => n.includes('Shadow Action')),
                );

                const clickPosts = fixture.requests.filter(
                    (r) =>
                        r.method === 'POST' &&
                        r.path === '/api/clickevents/clickednode',
                );
                const seqPosts = fixture.requests.filter(
                    (r) =>
                        r.method === 'POST' &&
                        r.path === '/api/clickevents/recordsequencedata',
                );
                assert.equal(clickPosts.length, 3);
                assert.equal(seqPosts.length, 1);
                assert.equal(seqPosts[0].headers['udan-realm'], 'UDAN');
                assert.equal(
                    seqPosts[0].headers.authorization,
                    'Bearer test-browser-jwt-token',
                );
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '3. Checks screen-size and tooltip placement across viewports (1920x1080, 1366x768, 1024x768) and DPR (1, 1.5)',
        async () => {
            const matrix = [
                {
                    width: 1920,
                    height: 1080,
                    dpr: 1,
                    expectedEnable: true,
                    expectedAlert: false,
                },
                {
                    width: 1366,
                    height: 768,
                    dpr: 1,
                    expectedEnable: true,
                    expectedAlert: true,
                },
                {
                    width: 1024,
                    height: 768,
                    dpr: 1,
                    expectedEnable: false,
                    expectedAlert: true,
                },
                {
                    width: 1024,
                    height: 768,
                    dpr: 1.5,
                    expectedEnable: true,
                    expectedAlert: true,
                },
            ];

            for (const entry of matrix) {
                const { context, page, pageErrors, consoleErrors } =
                    await setupSdkPage(browser, fixture, {
                        viewport: { width: entry.width, height: entry.height },
                        deviceScaleFactor: entry.dpr,
                    });
                try {
                    const checks = await page.evaluate(() => {
                        const sdk = window.__sdk;
                        const screenResult = sdk.checkScreenSize(window);

                        const target = document.getElementById('target-center');
                        sdk.addToolTip(
                            target,
                            target,
                            null,
                            null,
                            false,
                            false,
                            false,
                            'Click this button to continue',
                            true,
                            false,
                        );

                        const shadowRoot =
                            document.getElementById(
                                'udan-react-root',
                            ).shadowRoot;
                        const tooltip =
                            shadowRoot.getElementById('uda-tooltip');
                        const rect = tooltip.getBoundingClientRect();
                        const topLeftResult = sdk.getTooltipPositionClass(
                            document.getElementById('target-top-left'),
                            tooltip,
                        );
                        const bottomRightResult = sdk.getTooltipPositionClass(
                            document.getElementById('target-bottom-right'),
                            tooltip,
                        );

                        sdk.removeToolTip();

                        return {
                            screenResult,
                            tooltipRendered: Boolean(tooltip),
                            tooltipWidth: rect.width,
                            tooltipHeight: rect.height,
                            viewportWidth: window.innerWidth,
                            viewportHeight: window.innerHeight,
                            topLeftClass: topLeftResult.finalCssClass,
                            bottomRightClass: bottomRightResult.finalCssClass,
                            tooltipRemoved:
                                !shadowRoot.getElementById('uda-tooltip'),
                        };
                    });

                    assert.equal(
                        checks.screenResult.enablePluginForScreen,
                        entry.expectedEnable,
                        `viewport ${entry.width}x${entry.height} dpr=${entry.dpr}`,
                    );
                    assert.equal(
                        checks.screenResult.showScreenAlert,
                        entry.expectedAlert,
                        `viewport ${entry.width}x${entry.height} dpr=${entry.dpr}`,
                    );
                    assert.equal(
                        checks.screenResult.resolution.devicePixelRatio,
                        entry.dpr,
                    );
                    assert.equal(checks.tooltipRendered, true);
                    assert.ok(checks.tooltipWidth > 0);
                    assert.ok(checks.tooltipHeight > 0);
                    assert.ok(checks.tooltipWidth <= checks.viewportWidth);
                    assert.match(
                        checks.topLeftClass,
                        /^(top|right|bottom|left)(-(start|end))?$/,
                    );
                    assert.match(
                        checks.bottomRightClass,
                        /^(top|right|bottom|left)(-(start|end))?$/,
                    );
                    assert.equal(checks.tooltipRemoved, true);
                    assert.deepEqual(pageErrors, []);
                    assert.deepEqual(consoleErrors, []);
                } finally {
                    await context.close();
                }
            }
        },
    );

    await t.test(
        '4. Enforces UDAN-Realm + CORS preflight and handles 401, 400, and timeout without crashing page',
        async () => {
            fixture.resetRequests();
            const { context, page, pageErrors } = await setupSdkPage(
                browser,
                fixture,
            );
            try {
                const searchOk = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    const results = await sdk.fetchSearchResults({
                        keyword: 'Submit',
                        domain: window.location.host,
                        page: 0,
                    });
                    const statuses = await sdk.fetchStatuses({
                        category: 'sequenceList',
                    });
                    return { results, statuses };
                });

                assert.equal(searchOk.results.length, 1);
                assert.equal(searchOk.results[0].id, 42);
                assert.equal(searchOk.statuses.length, 1);

                const preflight = fixture.requests.find(
                    (r) =>
                        r.method === 'OPTIONS' && r.path === '/api/search/all',
                );
                assert.ok(preflight, 'Expected CORS OPTIONS preflight request');
                const requestedHeaders = String(
                    preflight.headers['access-control-request-headers'] || '',
                ).toLowerCase();
                assert.ok(
                    requestedHeaders.includes('udan-realm'),
                    `Expected preflight to request udan-realm, got: ${requestedHeaders}`,
                );
                assert.ok(
                    requestedHeaders.includes('authorization'),
                    `Expected preflight to request authorization, got: ${requestedHeaders}`,
                );
                const searchGet = fixture.requests.find(
                    (r) => r.method === 'GET' && r.path === '/api/search/all',
                );
                assert.ok(searchGet);
                assert.match(
                    String(searchGet.headers['udan-sdk-version']),
                    /^\d+\.\d+\.\d+/,
                );
                assert.equal(searchGet.headers['x-sdk-client'], undefined);
                assert.equal(searchGet.headers['udan-realm'], 'UDAN');
                assert.equal(
                    searchGet.headers.authorization,
                    'Bearer test-browser-jwt-token',
                );
                assert.equal(
                    searchGet.query.userSessionId,
                    'browser-session-user',
                );

                fixture.setNextFault({ status: 401 });
                const result401 = await page.evaluate(async () => {
                    let tokenEventFired = false;
                    document.addEventListener(
                        'UDAGetNewToken',
                        () => {
                            tokenEventFired = true;
                        },
                        { once: true },
                    );
                    try {
                        await window.__sdk.apiClient.get('/users/me');
                        return { rejected: false, tokenEventFired };
                    } catch (err) {
                        return {
                            rejected: true,
                            status: err.status,
                            tokenEventFired,
                        };
                    }
                });
                assert.equal(result401.rejected, true);
                assert.equal(result401.status, 401);
                assert.equal(result401.tokenEventFired, true);

                fixture.setNextFault({ status: 400 });
                const result400 = await page.evaluate(async () => {
                    try {
                        await window.__sdk.apiClient.get('/search/all');
                        return { rejected: false };
                    } catch (err) {
                        return { rejected: true, status: err.status };
                    }
                });
                assert.equal(result400.rejected, true);
                assert.equal(result400.status, 400);

                fixture.setNextFault({ delayMs: 400 });
                const resultTimeout = await page.evaluate(async () => {
                    try {
                        await window.__sdk.apiClient.get('/search/all', {
                            timeout: 50,
                        });
                        return { rejected: false };
                    } catch (err) {
                        return {
                            rejected: true,
                            code: err.code,
                            message: err.message,
                        };
                    }
                });
                assert.equal(resultTimeout.rejected, true);
                assert.equal(resultTimeout.code, 'ECONNABORTED');

                const pageStillAlive = await page.evaluate(
                    () => document.getElementById('submit-btn')?.textContent,
                );
                assert.equal(pageStillAlive, 'Submit Order');
                assert.deepEqual(pageErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '5. Sends the search to llmUrl when enableAISearch is true',
        async () => {
            fixture.resetRequests();
            // A second fixture server stands in for the external LLM search endpoint.
            const llmFixture = await startFixtureServer();
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const bases = [
                    llmFixture.apiBaseUrl,
                    `${llmFixture.apiBaseUrl}/`,
                ];
                const resultCounts = await page.evaluate(async (llmUrls) => {
                    const sdk = window.__sdk;
                    const counts = [];
                    for (const llmUrl of llmUrls) {
                        sdk.AppConfig({ enableAISearch: true, llmUrl });
                        const results = await sdk.fetchSearchResults({
                            keyword: 'Submit my order',
                            domain: window.location.host,
                            page: 0,
                        });
                        counts.push(results.length);
                    }
                    return counts;
                }, bases);

                assert.deepEqual(resultCounts, [1, 1]);
                const aiGets = llmFixture.requests.filter(
                    (r) => r.method === 'GET',
                );
                assert.deepEqual(
                    aiGets.map((r) => r.path),
                    ['/api/search/all', '/api/search/all'],
                );
                assert.equal(aiGets[0].query.query, 'Submit my order');
                assert.equal(
                    fixture.requests.filter((r) =>
                        r.path.startsWith('/api/search/'),
                    ).length,
                    0,
                );
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
                await llmFixture.close();
            }
        },
    );

    await t.test(
        '6. Playback fills inputs from matchedRecording.inputValues',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const played = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableAISearch: true });

                    for (const id of ['nickname-input', 'city-input']) {
                        const input = document.createElement('input');
                        input.id = id;
                        document
                            .getElementById('fixture-form')
                            .appendChild(input);
                    }

                    window.__clicked = [];
                    document.addEventListener('click', (event) => {
                        window.__clicked.push(event.target.id);
                    });

                    const steps = [
                        ['nickname-input', 'nickname', 'Tom & Jerry', 'True'],
                        ['email-input', 'email', 'obrien@example.com', 'True'],
                        ['city-input', 'city', 'Pune', 'False'],
                        ['role-select', 'role', 'editor', 'True'],
                    ];
                    const selectedRecordingDetails = {
                        matchedRecording: {
                            inputValues: steps.map(
                                ([, Input, InputValue, found]) => ({
                                    Input,
                                    InputValue,
                                    found,
                                }),
                            ),
                        },
                    };

                    const matched = [];
                    for (const [id, inputType] of steps) {
                        const element = document.getElementById(id);
                        const objectdata = JSON.stringify({
                            meta: { inputType },
                            node: {
                                nodeName: element.nodeName,
                                offset: sdk.getAbsoluteOffsets(element),
                            },
                        });
                        matched.push(
                            await sdk.matchNode({
                                node: { objectdata },
                                selectedRecordingDetails,
                            }),
                        );
                    }

                    return {
                        matched,
                        values: steps.map(
                            ([id]) => document.getElementById(id).value,
                        ),
                    };
                });

                assert.deepEqual(played.matched, [true, true, true, true]);
                assert.deepEqual(played.values, [
                    'Tom & Jerry',
                    'obrien@example.com',
                    '',
                    'editor',
                ]);

                // Only the <select> advances by itself; text inputs wait for Next.
                await page.waitForFunction(() =>
                    window.__clicked.includes('role-select'),
                );
                const clicked = await page.evaluate(() => window.__clicked);
                assert.deepEqual(clicked, ['role-select']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );
});
