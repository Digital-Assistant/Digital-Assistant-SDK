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
                        const savedStep = await sdk.saveClickData(element, id, {
                            inputType,
                            slowPlaybackTime: '0',
                        });
                        matched.push(
                            await sdk.matchNode({
                                index: 0,
                                node: savedStep,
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

    await t.test(
        '7. Decomposed playback handlers show a tooltip and click only where expected',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({
                        enableAISearch: false,
                        enableNodeTypeSelection: false,
                    });

                    const lab = document.createElement('div');
                    lab.id = 'handler-lab';
                    lab.innerHTML = `
                        <button id="h-button" type="button">Pay now</button>
                        <button id="h-calendar" type="button" aria-label="Open calendar">Cal</button>
                        <span id="h-span">Plain span</span>
                        <div><div><span id="h-select2" class="select2-selection">Pick</span></div></div>
                        <div><textarea id="h-textarea"></textarea></div>
                        <select id="h-select"><option value="a">A</option></select>
                        <input id="h-text" type="text" />
                        <input id="h-submit" type="submit" value="Send" />
                        <div id="h-default">Default node</div>
                    `;
                    document.body.appendChild(lab);

                    const clicked = new Set();
                    window.__handlerClicked = clicked;
                    for (const el of lab.querySelectorAll('[id^="h-"]')) {
                        el.addEventListener('click', () => clicked.add(el.id));
                    }

                    const tooltipText = () =>
                        document
                            .getElementById('udan-react-root')
                            ?.shadowRoot?.getElementById('uda-tooltip')
                            ?.textContent ?? null;

                    const recorded = (nodeName) => ({
                        objectdata: JSON.stringify({
                            meta: { slowPlaybackTime: '1' },
                            node: { nodeName },
                        }),
                    });

                    const ids = [
                        'h-button',
                        'h-calendar',
                        'h-span',
                        'h-select2',
                        'h-textarea',
                        'h-select',
                        'h-text',
                        'h-submit',
                        'h-default',
                    ];
                    const tooltips = {};
                    for (const id of ids) {
                        const node = document.getElementById(id);
                        sdk.matchAction(node, recorded(node.nodeName), {});
                        tooltips[id] = tooltipText();
                    }
                    return {
                        tooltips,
                        highlight: sdk.translate('highLightText'),
                        playNextAction: sdk.CONFIG.playNextAction,
                    };
                });

                for (const [id, text] of Object.entries(outcome.tooltips)) {
                    assert.notEqual(text, null, `No tooltip for #${id}`);
                }
                // Button, span, submit and default nodes use the highlight text
                for (const id of [
                    'h-button',
                    'h-span',
                    'h-submit',
                    'h-default',
                ]) {
                    assert.ok(
                        outcome.tooltips[id].includes(outcome.highlight),
                        `#${id} tooltip is "${outcome.tooltips[id]}"`,
                    );
                }
                // Textarea, select and text input wait for the user
                for (const id of ['h-textarea', 'h-select', 'h-text']) {
                    assert.ok(
                        !outcome.tooltips[id].includes(outcome.highlight),
                        `#${id} should not auto-advance`,
                    );
                }
                assert.equal(outcome.playNextAction, false);

                const autoClicked = [
                    'h-button',
                    'h-span',
                    'h-submit',
                    'h-default',
                ];
                await page.waitForFunction(
                    (ids) => ids.every((id) => window.__handlerClicked.has(id)),
                    autoClicked,
                );
                // The 1s timers for every node have fired by now
                await page.waitForTimeout(300);
                const clicked = await page.evaluate(() =>
                    [...window.__handlerClicked].sort(),
                );
                assert.deepEqual(clicked, [...autoClicked].sort());
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '8. AI search fills inputs, textarea, select and checkbox through matchAction',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableAISearch: true });

                    const lab = document.createElement('div');
                    lab.innerHTML = `
                        <input id="ai-name" type="text" />
                        <input id="ai-phone" type="tel" />
                        <div><textarea id="ai-notes"></textarea></div>
                        <select id="ai-plan"><option value="free">Free</option><option value="pro">Pro</option></select>
                        <input id="ai-terms-yes" name="terms" type="checkbox" value="yes" />
                        <input id="ai-terms-no" name="terms" type="checkbox" value="no" />
                    `;
                    document.body.appendChild(lab);

                    const events = [];
                    for (const id of ['ai-name', 'ai-notes', 'ai-plan']) {
                        const el = document.getElementById(id);
                        el.addEventListener('input', () =>
                            events.push(`input:${id}`),
                        );
                        el.addEventListener('change', () =>
                            events.push(`change:${id}`),
                        );
                    }

                    const rows = [
                        ['ai-name', 'full_name', 'Ada Lovelace', 'True'],
                        ['ai-phone', 'phone', '+1 555 0100', 'true'],
                        ['ai-notes', 'notes', 'Line one\nLine two', 'True'],
                        ['ai-plan', 'plan', 'pro', 'True'],
                        ['ai-terms-yes', 'terms', 'yes', 'True'],
                    ];
                    const selectedRecordingDetails = {
                        // Server fields this SDK does not know are tolerated
                        futureField: { nested: true },
                        matchedRecording: {
                            futureField: 1,
                            inputValues: rows.map(
                                ([, Input, InputValue, found]) => ({
                                    Input,
                                    InputValue,
                                    found,
                                    confidence: 0.9,
                                }),
                            ),
                        },
                    };

                    for (const [id, inputType] of rows) {
                        const node = document.getElementById(id);
                        sdk.matchAction(
                            node,
                            {
                                objectdata: JSON.stringify({
                                    meta: {
                                        inputType,
                                        slowPlaybackTime: '60',
                                    },
                                    node: { nodeName: node.nodeName },
                                }),
                            },
                            selectedRecordingDetails,
                        );
                    }
                    sdk.removeToolTip();
                    const value = (id) => document.getElementById(id).value;
                    return {
                        name: value('ai-name'),
                        phone: value('ai-phone'),
                        notes: value('ai-notes'),
                        plan: value('ai-plan'),
                        termsYes:
                            document.getElementById('ai-terms-yes').checked,
                        termsNo: document.getElementById('ai-terms-no').checked,
                        events,
                    };
                });

                assert.equal(outcome.name, 'Ada Lovelace');
                assert.equal(outcome.phone, '+1 555 0100');
                assert.equal(outcome.notes, 'Line one\nLine two');
                assert.equal(outcome.plan, 'pro');
                assert.equal(outcome.termsYes, true);
                assert.equal(outcome.termsNo, false);
                for (const id of ['ai-name', 'ai-notes']) {
                    assert.ok(outcome.events.includes(`input:${id}`));
                    assert.ok(outcome.events.includes(`change:${id}`));
                }
                assert.ok(outcome.events.includes('change:ai-plan'));
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test('9. Emits and handles UDA* custom DOM events', async () => {
        const { context, page, pageErrors, consoleErrors } = await setupSdkPage(
            browser,
            fixture,
        );
        try {
            const outcome = await page.evaluate(async () => {
                const sdk = window.__sdk;
                const seen = [];
                const record = (type) =>
                    document.addEventListener(type, (event) =>
                        seen.push({ type, detail: event.detail ?? null }),
                    );
                for (const type of [
                    'UDAPlayNext',
                    'UDAFutureEvent',
                    'UDAGetNewToken',
                ]) {
                    record(type);
                }
                let configUpdates = 0;
                window.addEventListener('UDAConfigUpdated', () => {
                    configUpdates += 1;
                });

                // trigger/on/off/once carry detail and honour removal
                const onceHits = [];
                sdk.once('UDAFutureEvent', (event) =>
                    onceHits.push(event.detail),
                );
                const onHits = [];
                const onListener = (event) => onHits.push(event.detail);
                sdk.on('UDAFutureEvent', onListener);
                sdk.trigger('UDAFutureEvent', {
                    detail: { id: 1, extra: ['unknown', 'fields'] },
                });
                sdk.trigger('UDAFutureEvent', { detail: { id: 2 } });
                sdk.off('UDAFutureEvent', onListener);
                sdk.trigger('UDAFutureEvent', { detail: { id: 3 } });

                // AppConfig announces a configuration update on window
                sdk.AppConfig({ enableSlowReplay: true });

                // A played button advances the playback after its click
                sdk.StorageUtil.setToStore(
                    'on',
                    sdk.CONFIG.RECORDING_IS_PLAYING,
                    true,
                );
                const button = document.createElement('button');
                button.id = 'event-button';
                button.textContent = 'Advance';
                document.body.appendChild(button);
                sdk.matchAction(
                    button,
                    {
                        objectdata: JSON.stringify({
                            meta: { slowPlaybackTime: '1' },
                            node: { nodeName: 'BUTTON' },
                        }),
                    },
                    {},
                );
                await new Promise((resolve) =>
                    document.addEventListener('UDAPlayNext', resolve, {
                        once: true,
                    }),
                );
                sdk.StorageUtil.setToStore(
                    'off',
                    sdk.CONFIG.RECORDING_IS_PLAYING,
                    true,
                );
                sdk.removeToolTip();

                return {
                    seen,
                    configUpdates,
                    onHits,
                    onceHits,
                };
            });

            assert.deepEqual(outcome.onceHits, [
                { id: 1, extra: ['unknown', 'fields'] },
            ]);
            assert.deepEqual(outcome.onHits, [
                { id: 1, extra: ['unknown', 'fields'] },
                { id: 2 },
            ]);
            assert.ok(outcome.configUpdates >= 1);
            const types = outcome.seen.map((entry) => entry.type);
            assert.equal(
                types.filter((type) => type === 'UDAFutureEvent').length,
                3,
            );
            assert.ok(types.includes('UDAPlayNext'));
            const playNext = outcome.seen.find(
                (entry) => entry.type === 'UDAPlayNext',
            );
            assert.equal(playNext.detail, null);
            assert.deepEqual(pageErrors, []);
            assert.deepEqual(consoleErrors, []);
        } finally {
            await context.close();
        }
    });

    await t.test(
        '10. Playback narrows by recordedNode.node.clickednodename without .expand-button hijack',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'expand-hijack-lab';
                    const saveBtn = document.createElement('button');
                    saveBtn.type = 'button';
                    saveBtn.className = 'action-btn';
                    saveBtn.textContent = 'Save';

                    const cancelExpandBtn = document.createElement('button');
                    cancelExpandBtn.type = 'button';
                    cancelExpandBtn.className = 'action-btn expand-button';
                    cancelExpandBtn.textContent = 'Cancel';

                    const deleteBtn = document.createElement('button');
                    deleteBtn.type = 'button';
                    deleteBtn.className = 'action-btn';
                    deleteBtn.textContent = 'Delete';

                    container.append(cancelExpandBtn, saveBtn, deleteBtn);
                    document.body.appendChild(container);

                    const savedSave = await sdk.saveClickData(saveBtn, 'Save', {
                        isPersonal: true,
                        slowPlaybackTime: '0',
                    });
                    const savedExpand = await sdk.saveClickData(
                        cancelExpandBtn,
                        'Cancel',
                        {
                            isPersonal: true,
                            slowPlaybackTime: '0',
                        },
                    );

                    // Shift position so matchNode skips exact coordinate match and enters searchNodes
                    container.style.marginTop = '40px';
                    container.style.marginLeft = '40px';

                    const clicked = [];
                    saveBtn.addEventListener('click', () =>
                        clicked.push('save'),
                    );
                    cancelExpandBtn.addEventListener('click', () =>
                        clicked.push('expand-cancel'),
                    );
                    deleteBtn.addEventListener('click', () =>
                        clicked.push('delete'),
                    );

                    const saveMatched = await sdk.matchNode({
                        index: 0,
                        node: savedSave,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const afterSave = [...clicked];
                    clicked.length = 0;

                    const expandMatched = await sdk.matchNode({
                        index: 0,
                        node: savedExpand,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const afterExpand = [...clicked];

                    sdk.removeToolTip();
                    container.remove();

                    return {
                        saveMatched,
                        afterSave,
                        expandMatched,
                        afterExpand,
                    };
                });

                assert.equal(outcome.saveMatched, true);
                assert.deepEqual(outcome.afterSave, ['save']);
                assert.equal(outcome.expandMatched, true);
                assert.deepEqual(outcome.afterExpand, ['expand-cancel']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '11. Playback narrows same-text links and buttons by href, name, aria-label/title, and id after layout shift',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'attr-narrow-lab';
                    container.style.display = 'flex';
                    container.style.gap = '12px';

                    const link1 = document.createElement('a');
                    link1.href = '#/items/1/edit';
                    link1.textContent = 'Edit';
                    const link2 = document.createElement('a');
                    link2.href = '#/items/2/edit';
                    link2.textContent = 'Edit';

                    const btn1 = document.createElement('button');
                    btn1.type = 'button';
                    btn1.name = 'edit-row-1';
                    btn1.setAttribute('aria-label', 'Edit Row 1');
                    btn1.title = 'Edit Row 1';
                    btn1.textContent = 'Edit';

                    const btn2 = document.createElement('button');
                    btn2.type = 'button';
                    btn2.name = 'edit-row-2';
                    btn2.setAttribute('aria-label', 'Edit Row 2');
                    btn2.title = 'Edit Row 2';
                    btn2.textContent = 'Edit';

                    container.append(link1, link2, btn1, btn2);
                    document.body.appendChild(container);

                    const savedLink2 = await sdk.saveClickData(link2, 'Edit', {
                        slowPlaybackTime: '0',
                    });
                    const savedBtn2 = await sdk.saveClickData(btn2, 'Edit', {
                        slowPlaybackTime: '0',
                    });

                    // Horizontal shift keeps offset.y identical so distance tie-breaker would pick index 0 without attribute narrowing
                    container.style.marginLeft = '60px';

                    const clicked = [];
                    link1.addEventListener('click', (e) => {
                        e.preventDefault();
                        clicked.push('link1');
                    });
                    link2.addEventListener('click', (e) => {
                        e.preventDefault();
                        clicked.push('link2');
                    });
                    btn1.addEventListener('click', () => clicked.push('btn1'));
                    btn2.addEventListener('click', () => clicked.push('btn2'));

                    const linkMatched = await sdk.matchNode({
                        index: 0,
                        node: savedLink2,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const btnMatched = await sdk.matchNode({
                        index: 0,
                        node: savedBtn2,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return { linkMatched, btnMatched, clicked };
                });

                assert.equal(outcome.linkMatched, true);
                assert.equal(outcome.btnMatched, true);
                assert.deepEqual(outcome.clicked, ['link2', 'btn2']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '12. Playback matches Tailwind/special-character classes without throwing DOMException',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    const distractor = document.createElement('div');
                    distractor.className = 'flex';
                    distractor.textContent = 'Distractor';

                    const target = document.createElement('div');
                    target.className =
                        'flex hover:bg-blue-500 w-1/2 text-[14px] p-2.5 !mt-0';
                    target.textContent = 'Tailwind Action';

                    container.append(distractor, target);
                    document.body.appendChild(container);

                    const saved = await sdk.saveClickData(
                        target,
                        'Tailwind Action',
                        { slowPlaybackTime: '0' },
                    );

                    container.style.marginTop = '40px';

                    const clicked = [];
                    distractor.addEventListener('click', () =>
                        clicked.push('distractor'),
                    );
                    target.addEventListener('click', () =>
                        clicked.push('target'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return { matched, clicked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['target']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '13. Playback matches 0-child leaf elements such as <i> icons',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    const deleteIcon = document.createElement('i');
                    deleteIcon.className = 'icon-delete';
                    deleteIcon.title = 'Delete Profile';

                    const editIcon = document.createElement('i');
                    editIcon.className = 'icon-edit';
                    editIcon.title = 'Edit Profile';

                    container.append(deleteIcon, editIcon);
                    document.body.appendChild(container);

                    const saved = await sdk.saveClickData(
                        editIcon,
                        'Edit Profile',
                        { slowPlaybackTime: '0' },
                    );

                    container.style.marginTop = '40px';

                    const clicked = [];
                    deleteIcon.addEventListener('click', () =>
                        clicked.push('delete-icon'),
                    );
                    editIcon.addEventListener('click', () =>
                        clicked.push('edit-icon'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return { matched, clicked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['edit-icon']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '14. Playback distinguishes sequential IDs (mat-input-1, mat-input-2, mat-input-3)',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.style.display = 'flex';
                    container.style.gap = '12px';

                    const inputs = [
                        'mat-input-1',
                        'mat-input-2',
                        'mat-input-3',
                    ].map((id) => {
                        const input = document.createElement('input');
                        input.id = id;
                        input.type = 'text';
                        container.appendChild(input);
                        return input;
                    });
                    document.body.appendChild(container);

                    const saved = await sdk.saveClickData(
                        inputs[1],
                        'Field 2',
                        { slowPlaybackTime: '0' },
                    );

                    container.style.marginLeft = '40px';

                    const invoked = [];
                    for (const input of inputs) {
                        input.addEventListener('mouseover', () =>
                            invoked.push(input.id),
                        );
                    }

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });

                    sdk.removeToolTip();
                    container.remove();

                    return { matched, invoked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.invoked, ['mat-input-2']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '15. Playback matches <select> after options are dynamically appended',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    const select = document.createElement('select');
                    select.name = 'country';
                    for (const code of ['US', 'CA']) {
                        const opt = document.createElement('option');
                        opt.value = code;
                        opt.textContent = code;
                        select.appendChild(opt);
                    }
                    container.appendChild(select);
                    document.body.appendChild(container);

                    const saved = await sdk.saveClickData(select, 'Country', {
                        slowPlaybackTime: '0',
                    });

                    container.style.marginTop = '40px';
                    for (const code of ['UK', 'DE', 'FR', 'JP', 'IN']) {
                        const opt = document.createElement('option');
                        opt.value = code;
                        opt.textContent = code;
                        select.appendChild(opt);
                    }

                    const invoked = [];
                    select.addEventListener('mouseover', () =>
                        invoked.push(select.name),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });

                    sdk.removeToolTip();
                    container.remove();

                    return { matched, invoked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.invoked, ['country']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '16. Playback prefers rendered target over hidden, excluded, and inert duplicates',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'rendered-filter-lab';
                    container.style.position = 'relative';
                    container.style.minHeight = '400px';

                    const target = document.createElement('button');
                    target.type = 'button';
                    target.className = 'submit-order-btn';
                    target.textContent = 'Submit Order';

                    container.appendChild(target);
                    document.body.prepend(container);

                    // Record near top-left (y ~ 8px) with isPersonal so hidden duplicates with empty innerText still pass compareNodes
                    const savedPersonal = await sdk.saveClickData(
                        target,
                        'Submit Order',
                        { isPersonal: true, slowPlaybackTime: '0' },
                    );
                    const savedRegular = await sdk.saveClickData(
                        target,
                        'Submit Order',
                        { slowPlaybackTime: '0' },
                    );

                    // Insert hidden (0, 0) duplicate and shift visible target far below
                    const hiddenDup = document.createElement('button');
                    hiddenDup.type = 'button';
                    hiddenDup.className = 'submit-order-btn';
                    hiddenDup.textContent = 'Submit Order';
                    hiddenDup.style.display = 'none';

                    const visibilityHiddenDup =
                        document.createElement('button');
                    visibilityHiddenDup.type = 'button';
                    visibilityHiddenDup.className = 'submit-order-btn';
                    visibilityHiddenDup.textContent = 'Submit Order';
                    visibilityHiddenDup.style.visibility = 'hidden';

                    const excludedWrap = document.createElement('div');
                    excludedWrap.className = 'uda_exclude';
                    const excludedDup = document.createElement('button');
                    excludedDup.type = 'button';
                    excludedDup.className = 'submit-order-btn';
                    excludedDup.textContent = 'Submit Order';
                    excludedWrap.appendChild(excludedDup);

                    const inertWrap = document.createElement('div');
                    inertWrap.setAttribute('inert', '');
                    const inertDup = document.createElement('button');
                    inertDup.type = 'button';
                    inertDup.className = 'submit-order-btn';
                    inertDup.textContent = 'Submit Order';
                    inertWrap.appendChild(inertDup);

                    container.insertBefore(hiddenDup, target);
                    container.insertBefore(visibilityHiddenDup, target);
                    container.insertBefore(excludedWrap, target);
                    container.insertBefore(inertWrap, target);

                    // Shift visible target down without growing total page height (container already has minHeight)
                    target.style.marginTop = '220px';

                    const clicked = [];
                    hiddenDup.addEventListener('click', () =>
                        clicked.push('hidden'),
                    );
                    visibilityHiddenDup.addEventListener('click', () =>
                        clicked.push('visibility-hidden'),
                    );
                    excludedDup.addEventListener('click', () =>
                        clicked.push('excluded'),
                    );
                    inertDup.addEventListener('click', () =>
                        clicked.push('inert'),
                    );
                    target.addEventListener('click', () =>
                        clicked.push('visible-target'),
                    );

                    const personalMatched = await sdk.matchNode({
                        index: 0,
                        node: savedPersonal,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const afterPersonal = [...clicked];
                    clicked.length = 0;

                    const regularMatched = await sdk.matchNode({
                        index: 0,
                        node: savedRegular,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const afterRegular = [...clicked];

                    sdk.removeToolTip();
                    container.remove();

                    return {
                        personalMatched,
                        afterPersonal,
                        regularMatched,
                        afterRegular,
                    };
                });

                assert.equal(outcome.personalMatched, true);
                assert.deepEqual(outcome.afterPersonal, ['visible-target']);
                assert.equal(outcome.regularMatched, true);
                assert.deepEqual(outcome.afterRegular, ['visible-target']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '17. Playback preserves hidden-only styled checkbox fallback and opacity-0 inputs',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'hidden-checkbox-lab';

                    // Visible unrelated text input on the same page
                    const textInput = document.createElement('input');
                    textInput.type = 'text';
                    textInput.name = 'customer-email';
                    textInput.id = 'customer-email';

                    // Hidden-only custom checkbox (display: none)
                    const hiddenCheckbox = document.createElement('input');
                    hiddenCheckbox.type = 'checkbox';
                    hiddenCheckbox.id = 'agree-terms';
                    hiddenCheckbox.name = 'agree-terms';
                    hiddenCheckbox.style.display = 'none';
                    const hiddenLabel = document.createElement('label');
                    hiddenLabel.htmlFor = 'agree-terms';
                    hiddenLabel.textContent = 'Agree to terms';

                    // Opacity-0 custom checkbox (still rendered, must never be filtered by opacity)
                    const opacityCheckbox = document.createElement('input');
                    opacityCheckbox.type = 'checkbox';
                    opacityCheckbox.id = 'subscribe-news';
                    opacityCheckbox.name = 'subscribe-news';
                    opacityCheckbox.style.opacity = '0';
                    const opacityLabel = document.createElement('label');
                    opacityLabel.htmlFor = 'subscribe-news';
                    opacityLabel.textContent = 'Subscribe to newsletter';

                    container.append(
                        textInput,
                        hiddenCheckbox,
                        hiddenLabel,
                        opacityCheckbox,
                        opacityLabel,
                    );
                    document.body.appendChild(container);

                    const savedHidden = await sdk.saveClickData(
                        hiddenCheckbox,
                        'Agree to terms',
                        { slowPlaybackTime: '0' },
                    );
                    const savedOpacity = await sdk.saveClickData(
                        opacityCheckbox,
                        'Subscribe to newsletter',
                        { slowPlaybackTime: '0' },
                    );

                    container.style.marginTop = '80px';

                    const invoked = [];
                    textInput.addEventListener('mouseover', () =>
                        invoked.push('text'),
                    );
                    hiddenCheckbox.addEventListener('mouseover', () =>
                        invoked.push('hidden-checkbox'),
                    );
                    opacityCheckbox.addEventListener('mouseover', () =>
                        invoked.push('opacity-checkbox'),
                    );

                    const hiddenMatched = await sdk.matchNode({
                        index: 0,
                        node: savedHidden,
                    });
                    const opacityMatched = await sdk.matchNode({
                        index: 0,
                        node: savedOpacity,
                    });

                    sdk.removeToolTip();
                    container.remove();

                    return { hiddenMatched, opacityMatched, invoked };
                });

                assert.equal(outcome.hiddenMatched, true);
                assert.equal(outcome.opacityMatched, true);
                assert.deepEqual(outcome.invoked, [
                    'hidden-checkbox',
                    'opacity-checkbox',
                ]);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '18. Playback stops with Playback Error when target is removed and only a contradicting sibling remains',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'contradiction-lab';

                    // Case A (non-personal): 2 child nodes give compareNodes enough tolerance to accept cancelBtn
                    const saveBtn = document.createElement('button');
                    saveBtn.type = 'button';
                    saveBtn.id = 'save-record-btn';
                    saveBtn.className = 'action-btn';
                    saveBtn.innerHTML =
                        '<i class="icon"></i><span>Save Record</span>';

                    const cancelBtn = document.createElement('button');
                    cancelBtn.type = 'button';
                    cancelBtn.id = 'cancel-record-btn';
                    cancelBtn.className = 'action-btn';
                    cancelBtn.innerHTML =
                        '<i class="icon"></i><span>Cancel Record</span>';

                    const deleteBtn = document.createElement('button');
                    deleteBtn.type = 'button';
                    deleteBtn.id = 'delete-record-btn';
                    deleteBtn.className = 'action-btn';
                    deleteBtn.innerHTML =
                        '<i class="icon"></i><span>Delete Record</span>';

                    const saveLink = document.createElement('a');
                    saveLink.href = '#';
                    saveLink.className = 'action-link';
                    saveLink.innerHTML =
                        '<i class="icon"></i><span>Save Link</span>';

                    const cancelLink = document.createElement('a');
                    cancelLink.href = '#';
                    cancelLink.className = 'action-link';
                    cancelLink.innerHTML =
                        '<i class="icon"></i><span>Cancel Link</span>';

                    container.append(
                        saveBtn,
                        cancelBtn,
                        deleteBtn,
                        saveLink,
                        cancelLink,
                    );
                    document.body.appendChild(container);

                    const savedRegular = await sdk.saveClickData(
                        saveBtn,
                        'Save Record',
                        { slowPlaybackTime: '0' },
                    );
                    const savedPersonal = await sdk.saveClickData(
                        saveBtn,
                        'Save Record',
                        { isPersonal: true, slowPlaybackTime: '0' },
                    );
                    const savedSentinelLink = await sdk.saveClickData(
                        saveLink,
                        'Save Link',
                        { slowPlaybackTime: '0' },
                    );

                    // Remove recorded targets: first test with 2 contradicting siblings, then 1 sole contradicting sibling, plus sentinel href="#"
                    saveBtn.remove();
                    saveLink.remove();

                    const clicked = [];
                    cancelBtn.addEventListener('click', () =>
                        clicked.push('cancel'),
                    );
                    deleteBtn.addEventListener('click', () =>
                        clicked.push('delete'),
                    );
                    cancelLink.addEventListener('click', (e) => {
                        e.preventDefault();
                        clicked.push('cancel-link');
                    });

                    const multiMatched = await sdk.matchNode({
                        index: 0,
                        node: savedRegular,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    // Remove deleteBtn so only sole contradicting sibling cancelBtn remains
                    deleteBtn.remove();

                    const soleRegularMatched = await sdk.matchNode({
                        index: 0,
                        node: savedRegular,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    const solePersonalMatched = await sdk.matchNode({
                        index: 0,
                        node: savedPersonal,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    const sentinelLinkMatched = await sdk.matchNode({
                        index: 0,
                        node: savedSentinelLink,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return {
                        multiMatched,
                        soleRegularMatched,
                        solePersonalMatched,
                        sentinelLinkMatched,
                        clicked,
                    };
                });

                assert.equal(outcome.multiMatched, false);
                assert.equal(outcome.soleRegularMatched, false);
                assert.equal(outcome.solePersonalMatched, false);
                assert.equal(outcome.sentinelLinkMatched, false);
                assert.deepEqual(outcome.clicked, []);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '19. Playback falls back from AND class query to tag lookup when an app dynamic class shifts to a sibling',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'dynamic-class-fallback-lab';

                    const dashboardTab = document.createElement('div');
                    dashboardTab.className = 'nav-tab Mui-selected';
                    dashboardTab.title = 'Dashboard';
                    dashboardTab.innerHTML =
                        '<i class="tab-icon"></i><span>Dashboard</span>';

                    const settingsTab = document.createElement('div');
                    settingsTab.className = 'nav-tab';
                    settingsTab.title = 'Settings';
                    settingsTab.innerHTML =
                        '<i class="tab-icon"></i><span>Settings</span>';

                    container.append(dashboardTab, settingsTab);
                    document.body.appendChild(container);

                    const saved = await sdk.saveClickData(
                        dashboardTab,
                        'Dashboard',
                        { slowPlaybackTime: '0' },
                    );

                    // App-specific active class shifts from Dashboard to Settings
                    dashboardTab.className = 'nav-tab';
                    settingsTab.className = 'nav-tab Mui-selected';
                    container.style.marginTop = '40px';

                    const clicked = [];
                    dashboardTab.addEventListener('click', () =>
                        clicked.push('dashboard'),
                    );
                    settingsTab.addEventListener('click', () =>
                        clicked.push('settings'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return { matched, clicked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['dashboard']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '20. Legacy playback picks exact row when page height doubles (no page.height Y scaling)',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                await page.setViewportSize({ width: 1280, height: 800 });
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const list = document.createElement('div');
                    list.id = 'dynamic-height-list';
                    const addRow = (idx) => {
                        const row = document.createElement('div');
                        row.style.height = '80px';
                        row.style.display = 'flex';
                        row.style.alignItems = 'center';
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'row-open-btn';
                        btn.textContent = 'Open';
                        btn.dataset.row = String(idx);
                        row.appendChild(btn);
                        list.appendChild(row);
                        return btn;
                    };

                    const buttons = [];
                    for (let i = 1; i <= 15; i++) {
                        buttons.push(addRow(i));
                    }
                    document.body.prepend(list);

                    // Capture row 10 and strip v2 locator/clickedpath to simulate a legacy DB recording
                    const savedRow10 = await sdk.saveClickData(
                        buttons[9],
                        'Open',
                        { slowPlaybackTime: '0' },
                    );
                    const legacyPayload = JSON.parse(savedRow10.objectdata);
                    delete legacyPayload.locator;
                    const legacyRecord = {
                        ...savedRow10,
                        clickedpath: '',
                        objectdata: JSON.stringify(legacyPayload),
                    };

                    // Append 15 more rows so document height roughly doubles
                    for (let i = 16; i <= 30; i++) {
                        buttons.push(addRow(i));
                    }

                    const clicked = [];
                    for (const btn of buttons) {
                        btn.addEventListener('click', () =>
                            clicked.push(btn.dataset.row),
                        );
                    }

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: legacyRecord,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    list.remove();

                    return { matched, clicked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['10']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '21. Playback matches fixed header button regardless of scroll offset',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                await page.setViewportSize({ width: 1280, height: 720 });
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const header = document.createElement('header');
                    header.style.position = 'fixed';
                    header.style.top = '12px';
                    header.style.left = '20px';
                    header.style.display = 'flex';
                    header.style.gap = '24px';
                    header.style.zIndex = '1000';

                    const fixedA = document.createElement('button');
                    fixedA.type = 'button';
                    fixedA.className = 'hdr-action';
                    fixedA.textContent = 'Action';

                    const fixedB = document.createElement('button');
                    fixedB.type = 'button';
                    fixedB.className = 'hdr-action';
                    fixedB.textContent = 'Action';

                    header.append(fixedA, fixedB);

                    const spacer = document.createElement('div');
                    spacer.style.height = '2400px';
                    const midBtn = document.createElement('button');
                    midBtn.type = 'button';
                    midBtn.className = 'hdr-action';
                    midBtn.textContent = 'Action';
                    midBtn.style.position = 'absolute';
                    midBtn.style.top = '812px';
                    midBtn.style.left = '20px';
                    spacer.appendChild(midBtn);

                    document.body.append(header, spacer);

                    // Scroll down to 800px and record fixedA (page top ~ 812px, viewport top = 12px)
                    window.scrollTo(0, 800);
                    const savedFixedA = await sdk.saveClickData(
                        fixedA,
                        'Action',
                        { slowPlaybackTime: '0' },
                    );

                    // Replay at top of page (scrollY = 0)
                    window.scrollTo(0, 0);

                    const clicked = [];
                    fixedA.addEventListener('click', () =>
                        clicked.push('fixedA'),
                    );
                    fixedB.addEventListener('click', () =>
                        clicked.push('fixedB'),
                    );
                    midBtn.addEventListener('click', () =>
                        clicked.push('midBtn'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: savedFixedA,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    header.remove();
                    spacer.remove();

                    return { matched, clicked };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['fixedA']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '22. Playback matches repeated table-row button after rows are inserted above via v2 rowTextHash',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const table = document.createElement('table');
                    table.id = 'orders-table';
                    const tbody = document.createElement('tbody');
                    table.appendChild(tbody);

                    const clicked = [];
                    const makeRow = (orderLabel) => {
                        const tr = document.createElement('tr');
                        const tdName = document.createElement('td');
                        tdName.textContent = orderLabel;
                        const tdAction = document.createElement('td');
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'row-edit-btn';
                        btn.textContent = 'Edit';
                        btn.addEventListener('click', () =>
                            clicked.push(orderLabel),
                        );
                        tdAction.appendChild(btn);
                        tr.append(tdName, tdAction);
                        return { tr, btn };
                    };

                    const initialRows = [
                        'Order #101',
                        'Order #102',
                        'Order #103',
                        'Order #104',
                    ].map(makeRow);
                    for (const row of initialRows) {
                        tbody.appendChild(row.tr);
                    }
                    document.body.prepend(table);

                    // Record clicking "Edit" on Order #103 (originally row 3)
                    const savedOrder103 = await sdk.saveClickData(
                        initialRows[2].btn,
                        'Edit',
                        { slowPlaybackTime: '0' },
                    );
                    const parsedObjectData = JSON.parse(
                        savedOrder103.objectdata,
                    );

                    // Insert 3 new rows ABOVE Order #101 so Order #103 shifts from row 3 to row 6
                    const insertedRows = [
                        'Order #098',
                        'Order #099',
                        'Order #100',
                    ].map(makeRow);
                    for (let i = insertedRows.length - 1; i >= 0; i--) {
                        tbody.insertBefore(
                            insertedRows[i].tr,
                            tbody.firstChild,
                        );
                    }

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: savedOrder103,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    table.remove();

                    return {
                        matched,
                        clicked,
                        clickedpath: savedOrder103.clickedpath,
                        hasRowHash: Boolean(
                            parsedObjectData.locator?.context?.rowTextHash,
                        ),
                        rawOrderInObjectData:
                            savedOrder103.objectdata.includes('Order #103'),
                    };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['Order #103']);
                assert.equal(outcome.hasRowHash, true);
                // Privacy hygiene: row text must be hashed, never stored raw in objectdata or clickedpath
                assert.equal(outcome.rawOrderInObjectData, false);
                assert.ok(outcome.clickedpath.length > 0);
                assert.ok(outcome.clickedpath.length <= 1000);
                assert.equal(outcome.clickedpath.includes('Order #103'), false);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '23. Step Editing preserves meta.originalLabel for playback and strips rowTextHash when marked isPersonal',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const table = document.createElement('table');
                    const tbody = document.createElement('tbody');
                    const tr = document.createElement('tr');
                    const tdInfo = document.createElement('td');
                    tdInfo.textContent = 'Account Holder Jane Doe';
                    const tdBtn = document.createElement('td');
                    const saveBtn = document.createElement('button');
                    saveBtn.type = 'button';
                    saveBtn.className = 'edit-step-btn';
                    saveBtn.textContent = 'Save';
                    const cancelBtn = document.createElement('button');
                    cancelBtn.type = 'button';
                    cancelBtn.className = 'edit-step-btn';
                    cancelBtn.textContent = 'Cancel';
                    tdBtn.append(cancelBtn, saveBtn);
                    tr.append(tdInfo, tdBtn);
                    tbody.appendChild(tr);
                    table.appendChild(tbody);
                    document.body.prepend(table);

                    const saved = await sdk.saveClickData(saveBtn, 'Save', {
                        slowPlaybackTime: '0',
                    });

                    // Rename step via StepEditingService.saveStepChanges (overwrites clickednodename & displayText)
                    const renamedResult = await sdk.saveStepChanges({
                        recordData: [saved],
                        index: 0,
                        stepEditValue: 'Click Save to submit customer form',
                        isUpdateMode: false,
                    });
                    const renamedStep = renamedResult.data[0];

                    // Toggle isPersonal -> must strip locator.context.rowTextHash
                    const personalSteps = sdk.togglePersonalInfo(
                        [renamedStep],
                        0,
                    );
                    const personalObj = JSON.parse(personalSteps[0].objectdata);

                    // Verify playback still matches the renamed step via meta.originalLabel
                    table.style.marginTop = '40px';
                    const clicked = [];
                    saveBtn.addEventListener('click', () =>
                        clicked.push('save'),
                    );
                    cancelBtn.addEventListener('click', () =>
                        clicked.push('cancel'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: renamedStep,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    table.remove();

                    return {
                        matched,
                        clicked,
                        originalLabel: JSON.parse(renamedStep.objectdata).meta
                            ?.originalLabel,
                        hadHashBeforePersonal: Boolean(
                            JSON.parse(renamedStep.objectdata).locator?.context
                                ?.rowTextHash,
                        ),
                        hasHashAfterPersonal: Boolean(
                            personalObj.locator?.context?.rowTextHash,
                        ),
                    };
                });

                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['save']);
                assert.equal(outcome.originalLabel, 'Save');
                assert.equal(outcome.hadHashBeforePersonal, true);
                assert.equal(outcome.hasHashAfterPersonal, false);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '24. Ambiguous legacy layout shift (1920 -> 1280 and 77% squeeze -> full) stops with Playback Error under Option A',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                await page.setViewportSize({ width: 1920, height: 1080 });
                const recorded = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const grid = document.createElement('div');
                    grid.id = 'fluid-grid-lab';
                    grid.style.display = 'grid';
                    grid.style.gridTemplateColumns = 'repeat(12, 1fr)';
                    grid.style.gap = '4px';
                    grid.style.width = '100%';

                    for (let i = 1; i <= 12; i++) {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'grid-cell-btn';
                        btn.textContent = 'Pick';
                        btn.dataset.col = String(i);
                        grid.appendChild(btn);
                    }
                    document.body.prepend(grid);

                    const col8 = grid.querySelector('[data-col="8"]');
                    const savedFull = await sdk.saveClickData(col8, 'Pick', {
                        slowPlaybackTime: '0',
                    });
                    const fullLegacyObj = JSON.parse(savedFull.objectdata);
                    delete fullLegacyObj.locator;

                    // Also record squeezed to 77% width at 1920px
                    document.body.style.maxWidth = '77%';
                    const savedSqueezed = await sdk.saveClickData(
                        col8,
                        'Pick',
                        { slowPlaybackTime: '0' },
                    );
                    const squeezedLegacyObj = JSON.parse(
                        savedSqueezed.objectdata,
                    );
                    delete squeezedLegacyObj.locator;
                    document.body.style.maxWidth = '';

                    return {
                        fullLegacy: {
                            ...savedFull,
                            clickedpath: '',
                            objectdata: JSON.stringify(fullLegacyObj),
                        },
                        squeezedLegacy: {
                            ...savedSqueezed,
                            clickedpath: '',
                            objectdata: JSON.stringify(squeezedLegacyObj),
                        },
                    };
                });

                // Replay squeezed legacy recording at full 1920px width -> Option A stops rather than picking col 6
                const squeezeOutcome = await page.evaluate(async (step) => {
                    const sdk = window.__sdk;
                    const clicked = [];
                    for (const btn of document.querySelectorAll(
                        '#fluid-grid-lab button',
                    )) {
                        btn.addEventListener('click', () =>
                            clicked.push(btn.dataset.col),
                        );
                    }
                    const matched = await sdk.matchNode({
                        index: 0,
                        node: step,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    sdk.removeToolTip();
                    return { matched, clicked };
                }, recorded.squeezedLegacy);

                // Shrink viewport to 1280x720 and replay 1920px legacy recording -> Option A stops rather than picking col 12
                await page.setViewportSize({ width: 1280, height: 720 });
                const resizeOutcome = await page.evaluate(async (step) => {
                    const sdk = window.__sdk;
                    const clicked = [];
                    for (const btn of document.querySelectorAll(
                        '#fluid-grid-lab button',
                    )) {
                        btn.addEventListener('click', () =>
                            clicked.push(btn.dataset.col),
                        );
                    }
                    const matched = await sdk.matchNode({
                        index: 0,
                        node: step,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    sdk.removeToolTip();
                    document.getElementById('fluid-grid-lab')?.remove();
                    return { matched, clicked };
                }, recorded.fullLegacy);

                assert.equal(squeezeOutcome.matched, false);
                assert.deepEqual(squeezeOutcome.clicked, []);
                assert.equal(resizeOutcome.matched, false);
                assert.deepEqual(resizeOutcome.clicked, []);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '25. Playback never bypasses content checks via node.offset or single-axis x||y alignment',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'offset-guard-lab';
                    container.style.position = 'relative';

                    const saveBtn = document.createElement('button');
                    saveBtn.type = 'button';
                    saveBtn.id = 'offset-save-btn';
                    saveBtn.className = 'offset-btn';
                    saveBtn.innerHTML =
                        '<i class="icon"></i><span>Save Item</span>';
                    container.appendChild(saveBtn);
                    document.body.prepend(container);

                    const saved = await sdk.saveClickData(
                        saveBtn,
                        'Save Item',
                        { slowPlaybackTime: '0' },
                    );
                    const originalOffsets = sdk.getAbsoluteOffsets(saveBtn);

                    // Replace Save with Cancel at the EXACT same (x, y) coordinates and inject node.offset
                    const cancelBtn = document.createElement('button');
                    cancelBtn.type = 'button';
                    cancelBtn.id = 'offset-cancel-btn';
                    cancelBtn.className = 'offset-btn';
                    cancelBtn.innerHTML =
                        '<i class="icon"></i><span>Cancel Item</span>';
                    saveBtn.replaceWith(cancelBtn);

                    const injectedObj = JSON.parse(saved.objectdata);
                    delete injectedObj.locator;
                    injectedObj.node.offset = originalOffsets;

                    const clicked = [];
                    cancelBtn.addEventListener('click', () =>
                        clicked.push('cancel'),
                    );

                    const offsetBypassMatched = await sdk.matchNode({
                        index: 0,
                        node: {
                            ...saved,
                            clickedpath: '',
                            objectdata: JSON.stringify(injectedObj),
                        },
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    // Single-axis x == x || y == y check in processDistanceOfNodes:
                    // 3 stacked buttons share the same x; recording btn3 must NOT short-circuit to btn1.
                    const col = document.createElement('div');
                    col.style.display = 'flex';
                    col.style.flexDirection = 'column';
                    col.style.gap = '60px';
                    const colBtns = ['row-1', 'row-2', 'row-3'].map((name) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.textContent = 'Select';
                        b.dataset.name = name;
                        col.appendChild(b);
                        return b;
                    });
                    container.appendChild(col);

                    const selectedRef = {
                        nodeInfo: sdk.getNodeInfo(colBtns[2]),
                        offset: sdk.getAbsoluteOffsets(colBtns[2]),
                    };
                    const picked = sdk.processDistanceOfNodes(
                        colBtns,
                        selectedRef,
                    );

                    sdk.removeToolTip();
                    container.remove();

                    return {
                        offsetBypassMatched,
                        clicked,
                        pickedName: picked ? picked.dataset.name : null,
                    };
                });

                assert.equal(outcome.offsetBypassMatched, false);
                assert.deepEqual(outcome.clicked, []);
                assert.equal(outcome.pickedName, 'row-3');
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '26. Symmetric Shadow DOM recording (addBodyEvents) and playback (matchNode) skips #udan-react-root',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    // Ensure #udan-react-root exists with an open shadow root holding a duplicate button
                    let udaHost = document.getElementById('udan-react-root');
                    let createdUdaHost = false;
                    if (!udaHost) {
                        udaHost = document.createElement('div');
                        udaHost.id = 'udan-react-root';
                        document.body.appendChild(udaHost);
                        createdUdaHost = true;
                    }
                    const udaShadow =
                        udaHost.shadowRoot ??
                        udaHost.attachShadow({ mode: 'open' });
                    const udaShadowBtn = document.createElement('button');
                    udaShadowBtn.type = 'button';
                    udaShadowBtn.className = 'shadow-pay-btn';
                    udaShadowBtn.textContent = 'Pay Shadow';
                    udaShadow.appendChild(udaShadowBtn);

                    // App open Shadow DOM component nested 14 light-DOM levels deep inside a [udaIgnoreClick="true"] container
                    const contentWrapper = document.createElement('div');
                    contentWrapper.id = 'content';
                    contentWrapper.setAttribute('udaIgnoreClick', 'true');
                    let deepest = contentWrapper;
                    for (let i = 0; i < 14; i++) {
                        const div = document.createElement('div');
                        deepest.appendChild(div);
                        deepest = div;
                    }
                    const appHost = document.createElement('div');
                    appHost.id = 'app-shadow-host';
                    deepest.appendChild(appHost);
                    document.body.prepend(contentWrapper);
                    const appShadow = appHost.attachShadow({ mode: 'open' });
                    const shadowBtn = document.createElement('button');
                    shadowBtn.type = 'button';
                    shadowBtn.className = 'shadow-pay-btn';
                    shadowBtn.textContent = 'Pay Shadow';
                    appShadow.appendChild(shadowBtn);

                    // Recording parity: addBodyEvents must attach to deeply nested appShadow button and skip #udan-react-root shadow
                    await sdk.addBodyEvents();
                    const appRecordedAttached = Boolean(
                        shadowBtn.addedClickRecord,
                    );
                    const udaRecordedAttached = Boolean(
                        udaShadowBtn.addedClickRecord,
                    );

                    const saved = await sdk.saveClickData(
                        shadowBtn,
                        'Pay Shadow',
                        { slowPlaybackTime: '0' },
                    );

                    appHost.style.marginTop = '80px';

                    const clicked = [];
                    shadowBtn.addEventListener('click', () =>
                        clicked.push('app-shadow'),
                    );
                    udaShadowBtn.addEventListener('click', () =>
                        clicked.push('uda-shadow'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    contentWrapper.remove();
                    udaShadowBtn.remove();
                    if (createdUdaHost) {
                        udaHost.remove();
                    }

                    return {
                        appRecordedAttached,
                        udaRecordedAttached,
                        matched,
                        clicked,
                    };
                });

                assert.equal(outcome.appRecordedAttached, true);
                assert.equal(outcome.udaRecordedAttached, false);
                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['app-shadow']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '27. Symmetric same-origin iframe recording (addBodyEvents) and playback (matchNode)',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    // Nest same-origin iframe >12 light-DOM levels deep alongside an excluded .uda_exclude iframe
                    const deepWrap = document.createElement('div');
                    let host = deepWrap;
                    for (let i = 0; i < 13; i++) {
                        const d = document.createElement('div');
                        host.appendChild(d);
                        host = d;
                    }
                    const iframe = document.createElement('iframe');
                    iframe.style.width = '500px';
                    iframe.style.height = '240px';
                    host.appendChild(iframe);

                    const excludedWrap = document.createElement('div');
                    excludedWrap.className = 'uda_exclude';
                    const excludedIframe = document.createElement('iframe');
                    excludedWrap.appendChild(excludedIframe);

                    document.body.prepend(excludedWrap, deepWrap);

                    const excludedDoc = excludedIframe.contentDocument;
                    excludedDoc.open();
                    excludedDoc.write(`<!doctype html><html><body>
                        <button type="button" class="frame-btn">Approve Frame</button>
                    </body></html>`);
                    excludedDoc.close();
                    const excludedApproveBtn =
                        excludedDoc.querySelector('button');

                    const iframeDoc = iframe.contentDocument;
                    iframeDoc.open();
                    iframeDoc.write(`<!doctype html><html><body>
                        <div>
                            <button type="button" class="frame-btn">Cancel Frame</button>
                            <button type="button" class="frame-btn">Approve Frame</button>
                        </div>
                    </body></html>`);
                    iframeDoc.close();

                    const buttons = Array.from(
                        iframeDoc.querySelectorAll('button'),
                    );
                    const cancelBtn = buttons[0];
                    const approveBtn = buttons[1];

                    await sdk.addBodyEvents();
                    const iframeAttached = Boolean(approveBtn.addedClickRecord);
                    const excludedIframeAttached = Boolean(
                        excludedApproveBtn.addedClickRecord,
                    );

                    const saved = await sdk.saveClickData(
                        approveBtn,
                        'Approve Frame',
                        { slowPlaybackTime: '0' },
                    );
                    // Iframe elements omit cross-document clickedpath so playback genuinely runs through searchNodes
                    const savedClickedPath = saved.clickedpath;

                    // Shift layout inside the iframe
                    const banner = iframeDoc.createElement('div');
                    banner.style.height = '60px';
                    iframeDoc.body.prepend(banner);

                    const clicked = [];
                    excludedApproveBtn.addEventListener('click', () =>
                        clicked.push('excluded-frame'),
                    );
                    cancelBtn.addEventListener('click', () =>
                        clicked.push('cancel-frame'),
                    );
                    approveBtn.addEventListener('click', () =>
                        clicked.push('approve-frame'),
                    );

                    const matched = await sdk.matchNode({
                        index: 0,
                        node: saved,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    deepWrap.remove();
                    excludedWrap.remove();

                    return {
                        iframeAttached,
                        excludedIframeAttached,
                        savedClickedPath,
                        matched,
                        clicked,
                    };
                });

                assert.equal(outcome.iframeAttached, true);
                assert.equal(outcome.excludedIframeAttached, false);
                assert.equal(outcome.savedClickedPath, '');
                assert.equal(outcome.matched, true);
                assert.deepEqual(outcome.clicked, ['approve-frame']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '28. Resolution, DPR, zoom, and squeeze matrix across fixed-width, centered, and fluid layouts',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture, {
                    viewport: { width: 1920, height: 1080 },
                    deviceScaleFactor: 2,
                });

            try {
                const recorded = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const mountLayout = (id, styleCss) => {
                        const wrap = document.createElement('div');
                        wrap.id = id;
                        wrap.setAttribute('style', styleCss);
                        for (let i = 1; i <= 12; i++) {
                            const cell = document.createElement('div');
                            cell.setAttribute('data-item-id', `${id}-col-${i}`);
                            const label = document.createElement('span');
                            label.textContent = `Col ${i}`;
                            const btn = document.createElement('button');
                            btn.type = 'button';
                            btn.className = `${id}-btn`;
                            btn.textContent = 'Go';
                            btn.dataset.col = String(i);
                            cell.append(label, btn);
                            wrap.appendChild(cell);
                        }
                        document.body.prepend(wrap);
                        return wrap;
                    };

                    const fixedWrap = mountLayout(
                        'matrix-fixed',
                        'display:grid;grid-template-columns:repeat(12,120px);gap:4px;width:1488px;',
                    );
                    const centeredWrap = mountLayout(
                        'matrix-centered',
                        'display:grid;grid-template-columns:repeat(12,80px);gap:4px;width:1004px;margin:16px auto;',
                    );
                    const fluidWrap = mountLayout(
                        'matrix-fluid',
                        'display:grid;grid-template-columns:repeat(12,1fr);gap:4px;width:100%;',
                    );

                    const fixedCol8 = fixedWrap.querySelector('[data-col="8"]');
                    const centeredCol8 =
                        centeredWrap.querySelector('[data-col="8"]');
                    const fluidCol8 = fluidWrap.querySelector('[data-col="8"]');

                    const stripCssPath = (step) => {
                        const obj = JSON.parse(step.objectdata);
                        if (obj.locator) {
                            delete obj.locator.cssPath;
                        }
                        return {
                            ...step,
                            clickedpath: '',
                            objectdata: JSON.stringify(obj),
                        };
                    };

                    const toLegacy = (step) => {
                        const obj = JSON.parse(step.objectdata);
                        delete obj.locator;
                        return {
                            ...step,
                            clickedpath: '',
                            objectdata: JSON.stringify(obj),
                        };
                    };

                    // Strip cssPath on v2 steps so playback goes through Tier 2-4 (searchNodes + narrowCandidates/rowTextHash)
                    const fixedV2 = stripCssPath(
                        await sdk.saveClickData(fixedCol8, 'Go', {
                            slowPlaybackTime: '0',
                        }),
                    );
                    const centeredV2 = stripCssPath(
                        await sdk.saveClickData(centeredCol8, 'Go', {
                            slowPlaybackTime: '0',
                        }),
                    );

                    // Record fluid col 8 squeezed to 77% width, then replay at full width & resized viewport
                    document.body.style.maxWidth = '77%';
                    const fluidSqueezedRaw = await sdk.saveClickData(
                        fluidCol8,
                        'Go',
                        { slowPlaybackTime: '0' },
                    );
                    document.body.style.maxWidth = '';

                    return {
                        dpr: window.devicePixelRatio,
                        fixedV2,
                        centeredV2,
                        fluidSqueezedV2: stripCssPath(fluidSqueezedRaw),
                        fixedLegacy: toLegacy(fixedV2),
                        centeredLegacy: toLegacy(centeredV2),
                        fluidSqueezedLegacy: toLegacy(fluidSqueezedRaw),
                    };
                });

                // Shrink viewport to 1280x720 at DPR=2 and apply CSS zoom 1.25
                await page.setViewportSize({ width: 1280, height: 720 });
                const outcome = await page.evaluate(async (rec) => {
                    const sdk = window.__sdk;
                    document.documentElement.style.zoom = '1.25';

                    const clicked = [];
                    for (const btn of document.querySelectorAll(
                        '#matrix-fixed button, #matrix-centered button, #matrix-fluid button',
                    )) {
                        btn.addEventListener('click', () =>
                            clicked.push(`${btn.className}:${btn.dataset.col}`),
                        );
                    }

                    // v2 recordings resolve exact col 8 across DPR=2, resize, zoom, and 77% squeeze -> full width
                    const fixedV2Matched = await sdk.matchNode({
                        index: 0,
                        node: rec.fixedV2,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const centeredV2Matched = await sdk.matchNode({
                        index: 0,
                        node: rec.centeredV2,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const fluidSqueezedV2Matched = await sdk.matchNode({
                        index: 0,
                        node: rec.fluidSqueezedV2,
                    });
                    await new Promise((r) => setTimeout(r, 50));
                    const afterV2 = [...clicked];
                    clicked.length = 0;

                    // Legacy recordings without locator stop safely under Option A across all 3 layout models
                    const fixedLegacyMatched = await sdk.matchNode({
                        index: 0,
                        node: rec.fixedLegacy,
                    });
                    const centeredLegacyMatched = await sdk.matchNode({
                        index: 0,
                        node: rec.centeredLegacy,
                    });
                    const fluidSqueezedLegacyMatched = await sdk.matchNode({
                        index: 0,
                        node: rec.fluidSqueezedLegacy,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    document.documentElement.style.zoom = '';
                    sdk.removeToolTip();
                    document.getElementById('matrix-fixed')?.remove();
                    document.getElementById('matrix-centered')?.remove();
                    document.getElementById('matrix-fluid')?.remove();

                    return {
                        fixedV2Matched,
                        centeredV2Matched,
                        fluidSqueezedV2Matched,
                        afterV2,
                        fixedLegacyMatched,
                        centeredLegacyMatched,
                        fluidSqueezedLegacyMatched,
                        afterLegacy: [...clicked],
                    };
                }, recorded);

                assert.equal(recorded.dpr, 2);
                assert.equal(outcome.fixedV2Matched, true);
                assert.equal(outcome.centeredV2Matched, true);
                assert.equal(outcome.fluidSqueezedV2Matched, true);
                assert.deepEqual(outcome.afterV2, [
                    'matrix-fixed-btn:8',
                    'matrix-centered-btn:8',
                    'matrix-fluid-btn:8',
                ]);
                assert.equal(outcome.fixedLegacyMatched, false);
                assert.equal(outcome.centeredLegacyMatched, false);
                assert.equal(outcome.fluidSqueezedLegacyMatched, false);
                assert.deepEqual(outcome.afterLegacy, []);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );

    await t.test(
        '29. Legacy DB fixtures (missing nodeInfo/nodePosition.x) and Angular _ngcontent-* elements replay safely',
        async () => {
            const { context, page, pageErrors, consoleErrors } =
                await setupSdkPage(browser, fixture);
            try {
                const outcome = await page.evaluate(async () => {
                    const sdk = window.__sdk;
                    sdk.AppConfig({ enableSlowReplay: true });

                    const container = document.createElement('div');
                    container.id = 'legacy-angular-lab';

                    const ngBtn = document.createElement('button');
                    ngBtn.type = 'button';
                    ngBtn.setAttribute('_ngcontent-abc-12', '');
                    ngBtn.className = 'mat-btn ng-star-inserted';
                    ngBtn.textContent = 'Continue';

                    const ngSibling = document.createElement('button');
                    ngSibling.type = 'button';
                    ngSibling.setAttribute('_ngcontent-abc-12', '');
                    ngSibling.className = 'mat-btn ng-star-inserted';
                    ngSibling.textContent = 'Back';

                    const dup1 = document.createElement('button');
                    dup1.type = 'button';
                    dup1.className = 'legacy-missing-info';
                    dup1.textContent = 'Apply';

                    const dup2 = document.createElement('button');
                    dup2.type = 'button';
                    dup2.className = 'legacy-missing-info';
                    dup2.textContent = 'Apply';

                    container.append(ngSibling, ngBtn, dup1, dup2);
                    document.body.prepend(container);

                    const savedNgRaw = await sdk.saveClickData(
                        ngBtn,
                        'Continue',
                        { slowPlaybackTime: '0' },
                    );
                    // Strip locator/clickedpath so playback genuinely exercises searchNodes -> compareNodes
                    // across Angular _ngcontent-* rebuild changes rather than Tier 1 cssPath shortcut.
                    const ngPayload = JSON.parse(savedNgRaw.objectdata);
                    delete ngPayload.locator;
                    const savedNg = {
                        ...savedNgRaw,
                        clickedpath: '',
                        objectdata: JSON.stringify(ngPayload),
                    };

                    // Simulate Angular rebuild changing _ngcontent-* attribute name and dropping ng-star-inserted
                    ngBtn.removeAttribute('_ngcontent-abc-12');
                    ngBtn.setAttribute('_ngcontent-xyz-99', '');
                    ngBtn.className = 'mat-btn';
                    container.style.marginTop = '40px';

                    const clicked = [];
                    ngBtn.addEventListener('click', () => clicked.push('ng'));
                    ngSibling.addEventListener('click', () =>
                        clicked.push('ng-sibling'),
                    );
                    dup1.addEventListener('click', () => clicked.push('dup1'));
                    dup2.addEventListener('click', () => clicked.push('dup2'));

                    const ngMatched = await sdk.matchNode({
                        index: 0,
                        node: savedNg,
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    // Legacy DB row with missing nodeInfo / NaN nodePosition -> stops cleanly without throwing or picking index 0
                    const legacyMissingInfo = await sdk.matchNode({
                        index: 0,
                        node: {
                            clickednodename: 'Apply',
                            clickedpath: '',
                            objectdata: JSON.stringify({
                                offset: { x: 10, y: 10 },
                                meta: {},
                                node: {
                                    nodeName: 'BUTTON',
                                    className: 'legacy-missing-info',
                                    innerText: 'Apply',
                                    nodeInfo: {
                                        nodePosition: {},
                                    },
                                },
                            }),
                        },
                    });
                    await new Promise((r) => setTimeout(r, 50));

                    sdk.removeToolTip();
                    container.remove();

                    return { ngMatched, legacyMissingInfo, clicked };
                });

                assert.equal(outcome.ngMatched, true);
                assert.equal(outcome.legacyMissingInfo, false);
                assert.deepEqual(outcome.clicked, ['ng']);
                assert.deepEqual(pageErrors, []);
                assert.deepEqual(consoleErrors, []);
            } finally {
                await context.close();
            }
        },
    );
});
