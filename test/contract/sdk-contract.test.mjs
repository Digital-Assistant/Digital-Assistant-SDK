import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const OPENAPI_PATH = path.join(__dirname, 'openapi.yaml');
const DIST_CJS = path.join(ROOT_DIR, 'dist/index.cjs.js');

const req = createRequire(import.meta.url);
const yaml = req('js-yaml');

function loadSpec() {
    const raw = fs.readFileSync(OPENAPI_PATH, 'utf8');
    return yaml.load(raw);
}

function loadSdk() {
    assert.ok(
        fs.existsSync(DIST_CJS),
        `Built SDK CJS bundle missing at ${DIST_CJS}. Run \`npm run build\` first.`,
    );
    return req(DIST_CJS);
}

function resolveSchemaRef(spec, schema) {
    if (!schema) return null;
    if (schema.$ref) {
        const prefix = '#/components/schemas/';
        assert.ok(
            schema.$ref.startsWith(prefix),
            `Unsupported schema $ref: ${schema.$ref}`,
        );
        const name = schema.$ref.slice(prefix.length);
        return spec.components?.schemas?.[name] || null;
    }
    return schema;
}

function collectRequiredFields(spec, schema) {
    const resolved = resolveSchemaRef(spec, schema);
    if (!resolved) return [];
    const required = [...(resolved.required || [])];
    if (Array.isArray(resolved.allOf)) {
        for (const sub of resolved.allOf) {
            required.push(...collectRequiredFields(spec, sub));
        }
    }
    return [...new Set(required)];
}

function resolveParameters(spec, op) {
    const rawParams = op.parameters || [];
    return rawParams.map((p) => {
        if (p.$ref) {
            const prefix = '#/components/parameters/';
            assert.ok(
                p.$ref.startsWith(prefix),
                `Unsupported parameter $ref: ${p.$ref}`,
            );
            return spec.components?.parameters?.[p.$ref.slice(prefix.length)];
        }
        return p;
    });
}

function matchOpenApiPath(spec, pathname) {
    if (spec.paths[pathname]) {
        return { template: pathname, pathItem: spec.paths[pathname] };
    }
    for (const [template, pathItem] of Object.entries(spec.paths)) {
        const regexSource =
            '^' +
            template
                .split('/')
                .map((seg) =>
                    seg.startsWith('{') && seg.endsWith('}')
                        ? '[^/]+'
                        : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                )
                .join('/') +
            '$';
        if (new RegExp(regexSource).test(pathname)) {
            return { template, pathItem };
        }
    }
    return null;
}

function readJsonBody(request) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        request.on('data', (chunk) => chunks.push(chunk));
        request.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if (!raw) {
                resolve(null);
                return;
            }
            try {
                resolve(JSON.parse(raw));
            } catch {
                resolve(raw);
            }
        });
        request.on('error', reject);
    });
}

async function startContractServer(spec) {
    const recordedCalls = [];
    let responseOverride = null;
    const responseQueue = [];

    const server = http.createServer(async (request, response) => {
        const reqUrl = new URL(request.url || '/', 'http://127.0.0.1');
        const pathname = reqUrl.pathname;
        const method = String(request.method || 'GET').toLowerCase();

        const matched = matchOpenApiPath(spec, pathname);
        if (!matched) {
            response.writeHead(404, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    error: `Path not in OpenAPI spec: ${pathname}`,
                }),
            );
            return;
        }

        const op = matched.pathItem[method];
        if (!op) {
            response.writeHead(405, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    error: `Method ${method.toUpperCase()} not in OpenAPI spec for ${matched.template}`,
                }),
            );
            return;
        }

        const params = resolveParameters(spec, op);
        for (const param of params) {
            if (param.in === 'header' && param.required) {
                const headerVal = request.headers[param.name.toLowerCase()];
                if (!headerVal || !String(headerVal).trim()) {
                    response.writeHead(400, {
                        'Content-Type': 'application/json',
                    });
                    response.end(
                        JSON.stringify({
                            error: `Missing required header ${param.name}`,
                        }),
                    );
                    return;
                }
            }
            if (param.in === 'query' && param.required) {
                const qVal = reqUrl.searchParams.get(param.name);
                if (!qVal || !qVal.trim()) {
                    response.writeHead(400, {
                        'Content-Type': 'application/json',
                    });
                    response.end(
                        JSON.stringify({
                            error: `Missing required query param ${param.name}`,
                        }),
                    );
                    return;
                }
            }
        }

        const requiresBearer =
            Array.isArray(op.security) &&
            op.security.some((sec) =>
                Boolean(sec.bearerAuth || sec.SecurityScheme),
            );
        if (requiresBearer) {
            const auth = request.headers.authorization;
            if (!auth || !String(auth).startsWith('Bearer ')) {
                response.writeHead(401, { 'Content-Type': 'application/json' });
                response.end(JSON.stringify({ error: 'Unauthorized' }));
                return;
            }
        }

        const realm = request.headers['udan-realm'];
        if (!realm || !String(realm).trim()) {
            response.writeHead(400, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({ error: 'UDAN-Realm header is required' }),
            );
            return;
        }

        const imperativeRequiredQuery = {
            '/api/search/all': ['domain', 'userSessionId'],
            '/api/search/withPermissions': ['domain'],
            '/api/search/{id}': ['domain'],
            '/api/search/withPermissions/{id}': ['domain'],
        };
        for (const qName of imperativeRequiredQuery[matched.template] || []) {
            const qVal = reqUrl.searchParams.get(qName);
            if (!qVal || !qVal.trim()) {
                response.writeHead(400, { 'Content-Type': 'application/json' });
                response.end(
                    JSON.stringify({
                        error: `Missing required query param ${qName}`,
                    }),
                );
                return;
            }
        }

        const body = await readJsonBody(request);
        const jsonSchema =
            op.requestBody?.content?.['application/json']?.schema;
        if (jsonSchema) {
            const schemaRequired = collectRequiredFields(spec, jsonSchema);
            const imperativeRequiredBody = {
                '/api/sequence/update': ['id'],
                '/api/clickevents/updateclickednode': ['id'],
                '/api/clickevents/sequence/delete': ['id'],
                '/api/votes': ['sequenceid'],
            };
            const requiredFields = [
                ...new Set([
                    ...schemaRequired,
                    ...(imperativeRequiredBody[matched.template] || []),
                ]),
            ];
            if (requiredFields.length > 0) {
                if (!body || typeof body !== 'object') {
                    response.writeHead(400, {
                        'Content-Type': 'application/json',
                    });
                    response.end(
                        JSON.stringify({ error: 'Missing JSON request body' }),
                    );
                    return;
                }
                for (const field of requiredFields) {
                    if (body[field] === undefined || body[field] === null) {
                        response.writeHead(400, {
                            'Content-Type': 'application/json',
                        });
                        response.end(
                            JSON.stringify({
                                error: `Missing required body field ${field}`,
                            }),
                        );
                        return;
                    }
                }
            }
        }

        recordedCalls.push({
            method: method.toUpperCase(),
            template: matched.template,
            pathname,
            query: Object.fromEntries(reqUrl.searchParams.entries()),
            headers: { ...request.headers },
            body,
        });

        if (responseOverride) {
            const next = responseOverride;
            responseOverride = null;
            response.writeHead(next.status, next.headers || {});
            response.end(next.rawBody ?? '');
            return;
        }

        if (responseQueue.length > 0) {
            const next = responseQueue.shift();
            response.writeHead(next.status ?? 200, {
                'Content-Type': 'application/json',
                ...(next.headers || {}),
            });
            response.end(next.rawBody ?? JSON.stringify(next.body ?? {}));
            return;
        }

        if (matched.template === '/api/clickevents/userclick') {
            response.writeHead(204);
            response.end();
            return;
        }

        if (matched.template === '/api/sequence/reindex/{id}') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    success: true,
                    message: 'Sequence reindexed successfully',
                }),
            );
            return;
        }

        if (
            matched.template === '/api/search/all' ||
            matched.template === '/api/search/withPermissions'
        ) {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify([
                    {
                        id: 10,
                        name: 'Contract Flow',
                        domain: reqUrl.searchParams.get('domain'),
                        usersessionid: null,
                        userclicknodelist: '1,2',
                        isValid: 1,
                        isIgnored: 0,
                        deleted: 0,
                        additionalParams: null,
                        userclicknodesSet: null,
                        sequenceVotes: null,
                    },
                ]),
            );
            return;
        }

        if (
            matched.template === '/api/search/{id}' ||
            matched.template === '/api/search/withPermissions/{id}'
        ) {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    id: 10,
                    name: 'Contract Flow',
                    domain: reqUrl.searchParams.get('domain'),
                    additionalParams: null,
                    userclicknodesSet: null,
                }),
            );
            return;
        }

        if (matched.template === '/api/status/category/{category}') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify([
                    {
                        id: 1,
                        name: 'Published',
                        description: null,
                        category: 'sequenceList',
                        order: null,
                        isActive: true,
                    },
                ]),
            );
            return;
        }

        if (matched.template === '/api/votes/{id}/{userSessionId}') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({
                    id: 1,
                    sequenceid: 10,
                    usersessionid: 'contract-user',
                    upvote: 1,
                    downvote: 0,
                }),
            );
            return;
        }

        if (matched.template === '/api/user/getsessionkey') {
            response.writeHead(200, { 'Content-Type': 'text/plain' });
            response.end('ABC12345678901234567');
            return;
        }

        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
            JSON.stringify({
                id: body?.id ?? 101,
                ...(body && typeof body === 'object' ? body : {}),
            }),
        );
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    return {
        apiBaseUrl: `http://127.0.0.1:${address.port}/api`,
        recordedCalls,
        setResponseOverride(override) {
            responseOverride = override;
        },
        // Replies to the next calls in order: { status?, body?, rawBody? }
        queueResponses(...responses) {
            responseQueue.push(...responses);
        },
        async close() {
            await new Promise((resolve) => server.close(resolve));
        },
    };
}

// Validates a value against the subset of OpenAPI 3 the Server spec uses.
// Unknown properties are allowed: the Server and the SDK both only grow.
function validateAgainstSchema(spec, schema, value, where, problems = []) {
    const resolved = resolveSchemaRef(spec, schema);
    if (!resolved) return problems;
    if (value === undefined) return problems;
    if (value === null) return problems; // nullable on the wire
    switch (resolved.type) {
        case 'integer':
            if (!Number.isInteger(value)) {
                problems.push(
                    `${where}: expected integer, got ${typeof value}`,
                );
            }
            break;
        case 'string':
            if (typeof value !== 'string') {
                problems.push(`${where}: expected string, got ${typeof value}`);
            } else if (
                resolved.maxLength !== undefined &&
                value.length > resolved.maxLength
            ) {
                problems.push(`${where}: longer than ${resolved.maxLength}`);
            }
            break;
        case 'boolean':
            if (typeof value !== 'boolean') {
                problems.push(`${where}: expected boolean`);
            }
            break;
        case 'array':
            if (!Array.isArray(value)) {
                problems.push(`${where}: expected array`);
            } else {
                value.forEach((item, i) =>
                    validateAgainstSchema(
                        spec,
                        resolved.items,
                        item,
                        `${where}[${i}]`,
                        problems,
                    ),
                );
            }
            break;
        case 'object': {
            if (typeof value !== 'object' || Array.isArray(value)) {
                problems.push(`${where}: expected object`);
                break;
            }
            for (const field of resolved.required || []) {
                if (value[field] === undefined || value[field] === null) {
                    problems.push(`${where}: missing required ${field}`);
                }
            }
            for (const [key, propSchema] of Object.entries(
                resolved.properties || {},
            )) {
                validateAgainstSchema(
                    spec,
                    propSchema,
                    value[key],
                    `${where}.${key}`,
                    problems,
                );
            }
            break;
        }
        default:
            break;
    }
    return problems;
}

function requestSchemaFor(spec, call) {
    const op = spec.paths[call.template][call.method.toLowerCase()];
    return op.requestBody?.content?.['application/json']?.schema;
}

test('SDK ↔ Server OpenAPI contract suite', async (t) => {
    const spec = loadSpec();
    const sdk = loadSdk();

    await t.test(
        '1. Every Server endpoint in ENDPOINT exists in openapi.yaml with matching method and path',
        () => {
            const expectedMappings = [
                {
                    key: 'CheckUserId',
                    method: 'post',
                    path: '/api/user/checkauthid',
                },
                {
                    key: 'GetSessionKey',
                    method: 'get',
                    path: '/api/user/getsessionkey',
                },
                {
                    key: 'CheckUserSession',
                    method: 'post',
                    path: '/api/user/checkusersession',
                },
                { key: 'Search', method: 'get', path: '/api/search/all' },
                {
                    key: 'SearchWithPermissions',
                    method: 'get',
                    path: '/api/search/withPermissions',
                },
                {
                    key: 'Record',
                    method: 'post',
                    path: '/api/clickevents/clickednode',
                },
                {
                    key: 'UpdateRecord',
                    method: 'post',
                    path: '/api/clickevents/updateclickednode',
                },
                {
                    key: 'RecordSequence',
                    method: 'post',
                    path: '/api/clickevents/recordsequencedata',
                },
                {
                    key: 'updateRecordSequence',
                    method: 'post',
                    path: '/api/sequence/update',
                },
                {
                    key: 'updateSequenceIndex',
                    method: 'post',
                    path: '/api/sequence/reindex/{id}',
                },
                {
                    key: 'UserClick',
                    method: 'put',
                    path: '/api/clickevents/userclick',
                },
                {
                    key: 'DeleteSequence',
                    method: 'post',
                    path: '/api/clickevents/sequence/delete',
                },
                { key: 'fetchRecord', method: 'get', path: '/api/search/{id}' },
                {
                    key: 'fetchRecord',
                    method: 'get',
                    path: '/api/search/withPermissions/{id}',
                },
                {
                    key: 'VoteRecord',
                    method: 'post',
                    path: '/api/votes',
                },
                {
                    key: 'fetchVoteRecord',
                    method: 'get',
                    path: '/api/votes/{id}/{userSessionId}',
                },
                {
                    key: 'statuses',
                    method: 'get',
                    path: '/api/status/category/{category}',
                },
            ];

            assert.equal(
                spec.components?.securitySchemes?.SecurityScheme?.type,
                'openIdConnect',
            );
            assert.ok(
                spec.paths['/api/clickevents']?.post,
                'Expected POST /api/clickevents in Server OpenAPI spec',
            );

            for (const mapping of expectedMappings) {
                assert.ok(
                    Object.prototype.hasOwnProperty.call(
                        sdk.ENDPOINT,
                        mapping.key,
                    ),
                    `Missing ENDPOINT.${mapping.key}`,
                );
                const rawTemplate = sdk.ENDPOINT[mapping.key];
                const rawPath = rawTemplate.split('?')[0];
                const normalizedEndpointPath = `/api${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}`;
                const opPath = mapping.path;

                assert.ok(
                    spec.paths[opPath],
                    `OpenAPI missing path ${opPath} (for ENDPOINT.${mapping.key})`,
                );
                assert.ok(
                    spec.paths[opPath][mapping.method],
                    `OpenAPI missing ${mapping.method.toUpperCase()} on ${opPath}`,
                );

                const templatePrefix = normalizedEndpointPath.split('#')[0];
                if (!opPath.includes('{')) {
                    assert.equal(normalizedEndpointPath, opPath);
                } else {
                    assert.ok(
                        opPath.startsWith(templatePrefix.replace(/\/$/, '')),
                        `ENDPOINT.${mapping.key} (${normalizedEndpointPath}) does not align with OpenAPI path ${opPath}`,
                    );
                }
            }
        },
    );

    await t.test(
        '2. Live SDK service calls satisfy OpenAPI methods, required params, bodies, and headers',
        async () => {
            const contractServer = await startContractServer(spec);
            try {
                sdk.AppConfig({
                    environment: 'TEST',
                    apiBaseUrl: contractServer.apiBaseUrl,
                    realm: 'UDAN',
                    clientId: 'udan-contract-test',
                    enablePermissions: false,
                });
                sdk.apiClient.updateBaseURL(contractServer.apiBaseUrl);
                sdk.apiClient.getAxiosInstance().defaults.proxy = false;
                sdk.setAuthToken({
                    token: 'contract-jwt-token',
                    expiresAt: Date.now() + 60_000,
                });
                sdk.store.dispatch(
                    sdk.userSlice.actions.setUserSessionData({
                        authData: {
                            id: 'contract-user-id',
                            token: 'contract-jwt-token',
                        },
                        sessionKey: 'contract-session-key',
                    }),
                );

                const searchRes = await sdk.fetchSearchResults({
                    keyword: 'login',
                    domain: 'example.com',
                    page: 0,
                });
                assert.equal(searchRes.length, 1);

                const searchPermRes = await sdk.fetchSearchResults({
                    keyword: 'login',
                    domain: 'example.com',
                    page: 0,
                    additionalParams: JSON.stringify({ role: 'admin' }),
                });
                assert.equal(searchPermRes.length, 1);

                const recById = await sdk.fetchRecord({
                    id: '10',
                    domain: 'example.com',
                });
                assert.equal(recById.id, 10);

                const recWithPerm = await sdk.fetchRecord({
                    id: '10',
                    domain: 'example.com',
                    additionalParams: JSON.stringify({ role: 'admin' }),
                });
                assert.equal(recWithPerm.id, 10);

                const clicked = await sdk.recordClicks({
                    domain: 'example.com',
                    clickednodename: 'Login',
                });
                assert.equal(clicked.id, 101);

                const updatedClick = await sdk.updateRecordClicks({
                    id: 101,
                    clickednodename: 'Sign In',
                });
                assert.equal(updatedClick.id, 101);

                const recordedSeq = await sdk.recordSequence({
                    name: 'Login Sequence',
                    domain: 'example.com',
                });
                assert.equal(recordedSeq.id, 101);

                const updatedSeq = await sdk.updateRecording({
                    id: 101,
                    name: 'Updated Login Sequence',
                });
                assert.equal(updatedSeq.id, 101);

                const reindexed = await sdk.updateSequnceIndex(101);
                assert.equal(reindexed.success, true);

                await sdk.recordUserClickData('sequencerecord', 'Login', 10);
                await sdk.userClick({
                    usersessionid: 'contract-user-id',
                    clickedname: 'Login',
                    clicktype: 'sequencerecord',
                });

                const deleted = await sdk.deleteRecording({ id: 101 });
                assert.equal(deleted.id, 101);

                const statuses = await sdk.fetchStatuses({
                    category: 'sequenceList',
                });
                assert.equal(statuses[0].name, 'Published');

                const voteRes = await sdk.vote({ id: 10 }, 'up');
                assert.equal(voteRes.status, 200);

                const voteRecord = await sdk.getVoteRecord({ id: 10 });
                assert.equal(voteRecord.sequenceid, 10);

                const stepSave = await sdk.saveStepChanges({
                    recordData: [
                        {
                            id: 101,
                            objectdata: JSON.stringify({
                                meta: { displayText: 'Old' },
                            }),
                        },
                    ],
                    index: 0,
                    stepEditValue: 'New',
                    isUpdateMode: true,
                    recordingId: 101,
                });
                assert.equal(stepSave.success, true);

                assert.ok(contractServer.recordedCalls.length >= 14);
                for (const call of contractServer.recordedCalls) {
                    assert.equal(
                        call.headers['udan-realm'],
                        'UDAN',
                        `Missing UDAN-Realm on ${call.method} ${call.pathname}`,
                    );
                    assert.equal(
                        call.headers.authorization,
                        'Bearer contract-jwt-token',
                        `Missing Bearer token on ${call.method} ${call.pathname}`,
                    );
                    assert.equal(
                        call.headers['udan-sdk-version'],
                        req(path.join(ROOT_DIR, 'package.json')).version,
                        `Wrong UDAN-SDK-Version on ${call.method} ${call.pathname}`,
                    );
                    assert.equal(call.headers['udan-client'], undefined);
                    assert.equal(call.headers['x-sdk-client'], undefined);
                }
            } finally {
                await contractServer.close();
            }
        },
    );

    await t.test(
        '3. Rejects missing UDAN-Realm config and handles nullable/204 responses safely',
        async () => {
            const contractServer = await startContractServer(spec);
            try {
                sdk.apiClient.updateBaseURL(contractServer.apiBaseUrl);
                sdk.apiClient.getAxiosInstance().defaults.proxy = false;
                sdk.AppConfig({
                    environment: 'TEST',
                    apiBaseUrl: contractServer.apiBaseUrl,
                    realm: 'UDAN',
                    clientId: 'udan-contract-test',
                });

                contractServer.setResponseOverride({
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                    rawBody: JSON.stringify([
                        {
                            id: 77,
                            name: null,
                            domain: 'example.com',
                            additionalParams: null,
                            userclicknodesSet: null,
                            sequenceVotes: null,
                        },
                    ]),
                });
                const nullableSearch = await sdk.fetchSearchResults({
                    domain: 'example.com',
                    page: 0,
                });
                assert.equal(nullableSearch.length, 1);
                assert.equal(nullableSearch[0].additionalParams, null);

                contractServer.setResponseOverride({
                    status: 204,
                    rawBody: '',
                });
                const emptyVote = await sdk.getVoteRecord({ id: 10 });
                assert.equal(emptyVote, '');

                contractServer.setResponseOverride({
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                    rawBody: 'null',
                });
                const nullRecord = await sdk.fetchRecord({
                    id: '999',
                    domain: 'example.com',
                });
                assert.equal(nullRecord, null);

                const callsBeforeMissingRealm =
                    contractServer.recordedCalls.length;
                sdk.AppConfig({ realm: '' });
                await assert.rejects(
                    () => sdk.apiClient.get('/users/me'),
                    (err) =>
                        typeof err?.message === 'string' &&
                        err.message.includes('realm required'),
                );
                assert.equal(
                    contractServer.recordedCalls.length,
                    callsBeforeMissingRealm,
                );
            } finally {
                sdk.AppConfig({
                    realm: 'UDAN',
                    clientId: 'udan-contract-test',
                });
                sdk.clearAuthToken();
                await contractServer.close();
            }
        },
    );

    await t.test(
        '4. Sends the search to llmUrl when enableAISearch is true',
        async () => {
            const apiServer = await startContractServer(spec);
            // Stands in for the external LLM search endpoint. Its base path ends
            // in /api, so the AI search path matches the spec's /api/search/all.
            const llmServer = await startContractServer(spec);
            const { enableAISearch, llmUrl } = sdk.AppConfig({});
            try {
                sdk.apiClient.updateBaseURL(apiServer.apiBaseUrl);
                sdk.apiClient.getAxiosInstance().defaults.proxy = false;
                sdk.setAuthToken({
                    token: 'contract-jwt-token',
                    expiresAt: Date.now() + 60_000,
                });

                const bases = [
                    llmServer.apiBaseUrl,
                    `${llmServer.apiBaseUrl}/`,
                ];
                for (const base of bases) {
                    sdk.AppConfig({ enableAISearch: true, llmUrl: base });
                    const results = await sdk.fetchSearchResults({
                        keyword: 'create a new order',
                        domain: 'example.com',
                        page: 0,
                    });
                    assert.equal(results.length, 1);
                }

                assert.deepEqual(
                    llmServer.recordedCalls.map((call) => call.pathname),
                    ['/api/search/all', '/api/search/all'],
                );
                assert.equal(
                    llmServer.recordedCalls[0].query.query,
                    'create a new order',
                );
                assert.equal(
                    apiServer.recordedCalls.filter((call) =>
                        call.pathname.startsWith('/api/search/'),
                    ).length,
                    0,
                );
            } finally {
                sdk.AppConfig({ enableAISearch, llmUrl });
                sdk.apiClient.updateBaseURL('');
                sdk.clearAuthToken();
                await apiServer.close();
                await llmServer.close();
            }
        },
    );

    function configureSdk(sdk, contractServer) {
        sdk.AppConfig({
            environment: 'TEST',
            apiBaseUrl: contractServer.apiBaseUrl,
            realm: 'UDAN',
            clientId: 'udan-contract-test',
            enablePermissions: false,
        });
        sdk.apiClient.updateBaseURL(contractServer.apiBaseUrl);
        sdk.apiClient.getAxiosInstance().defaults.proxy = false;
        sdk.setAuthToken({
            token: 'contract-jwt-token',
            expiresAt: Date.now() + 60_000,
        });
        sdk.store.dispatch(
            sdk.userSlice.actions.setUserSessionData({
                authData: {
                    id: 'contract-user-id',
                    token: 'contract-jwt-token',
                },
                sessionKey: 'contract-session-key',
            }),
        );
    }

    const FUTURE = { addedLater: { nested: [1, 'two'] } };

    await t.test(
        '5. Typed request bodies match the OpenAPI schemas, with and without optional fields',
        async () => {
            const contractServer = await startContractServer(spec);
            try {
                configureSdk(sdk, contractServer);

                const step = (extra = {}) => ({
                    clickednodename: 'Save',
                    objectdata: JSON.stringify({
                        node: { nodeName: 'BUTTON' },
                        meta: { displayText: 'Save', ...FUTURE },
                    }),
                    html5: 0,
                    clickedpath: 'body > button',
                    urlpath: '/orders',
                    domain: 'example.com',
                    createdat: 1700000000000,
                    ...extra,
                });

                // Every optional field omitted
                await sdk.recordClicks({});
                await sdk.updateRecordClicks({ id: 5 });
                await sdk.recordSequence({});
                await sdk.updateRecording({ id: 5 });
                await sdk.deleteRecording({ id: 5 });
                await sdk.userClick({ usersessionid: 'contract-user-id' });

                // Every typed field set, plus fields this SDK does not know
                await sdk.recordClicks(step(FUTURE));
                await sdk.updateRecordClicks(step({ id: 5, ...FUTURE }));
                await sdk.recordSequence({
                    name: 'Create order',
                    domain: 'example.com',
                    userclicknodelist: '1,2',
                    createdat: 1700000000000,
                    isValid: 1,
                    isIgnored: 0,
                    deleted: 0,
                    additionalParams: { slowPlaybackTime: '2' },
                    userclicknodesSet: [step({ id: 1 }), step({ id: 2 })],
                    ...FUTURE,
                });
                await sdk.updateRecording({
                    id: 5,
                    name: 'Renamed',
                    ...FUTURE,
                });
                await sdk.deleteRecording({ id: 5, ...FUTURE });
                await sdk.userClick({
                    usersessionid: 'contract-user-id',
                    clicktype: 'sequencerecord',
                    clickedname: 'Save',
                    recordid: 5,
                    domain: 'example.com',
                    createdat: 1700000000000,
                    ...FUTURE,
                });
                await sdk.recordUserClickData('search', 'order', 5);
                await sdk.vote({ id: 10 }, 'up');

                // Orchestrated saves
                const saved = await sdk.finalSaveSequence(
                    { name: 'Create order', domain: 'example.com', ...FUTURE },
                    [step(), step({ id: 9 })],
                );
                assert.equal(saved.updatedRecordData.length, 2);
                await sdk.postRecordSequenceData({
                    name: 'Posted',
                    domain: 'example.com',
                    userclicknodesSet: [step({ id: 1 })],
                });
                await sdk.updateRecordSequenceData({
                    id: 5,
                    name: 'Updated',
                    domain: 'example.com',
                    userclicknodesSet: [step({ id: 1 })],
                });
                const stepSave = await sdk.saveStepChanges({
                    recordData: [
                        step({ id: 101 }),
                        // Step without objectdata or meta at all
                        { id: 102 },
                    ],
                    index: 1,
                    stepEditValue: 'Renamed step',
                    isUpdateMode: true,
                    recordingId: 101,
                    slowPlaybackTime: 3,
                    skipDuringPlay: false,
                    isPersonal: true,
                    tooltipInfo: 'Hint',
                });
                assert.equal(stepSave.success, true);

                const jsonCalls = contractServer.recordedCalls.filter((call) =>
                    requestSchemaFor(spec, call),
                );
                assert.ok(
                    jsonCalls.length >= 18,
                    `Only ${jsonCalls.length} calls had a JSON body schema`,
                );
                const templates = new Set(
                    jsonCalls.map((call) => call.template),
                );
                for (const template of [
                    '/api/clickevents/clickednode',
                    '/api/clickevents/updateclickednode',
                    '/api/clickevents/recordsequencedata',
                    '/api/clickevents/sequence/delete',
                    '/api/sequence/update',
                    '/api/clickevents/userclick',
                    '/api/votes',
                ]) {
                    assert.ok(
                        templates.has(template),
                        `No call to ${template}`,
                    );
                }
                for (const call of jsonCalls) {
                    const problems = validateAgainstSchema(
                        spec,
                        requestSchemaFor(spec, call),
                        call.body,
                        `${call.method} ${call.template}`,
                    );
                    assert.deepEqual(problems, []);
                }

                // Unknown fields reach the wire untouched
                const futureClick = contractServer.recordedCalls.find(
                    (call) =>
                        call.template === '/api/clickevents/clickednode' &&
                        call.body?.addedLater,
                );
                assert.deepEqual(
                    futureClick.body.addedLater,
                    FUTURE.addedLater,
                );

                // Editing a step keeps the unknown objectdata fields
                const stepUpdate = contractServer.recordedCalls
                    .filter(
                        (call) =>
                            call.template ===
                            '/api/clickevents/updateclickednode',
                    )
                    .pop();
                const meta = JSON.parse(stepUpdate.body.objectdata).meta;
                assert.deepEqual(meta, {
                    displayText: 'Renamed step',
                    slowPlaybackTime: 3,
                    skipDuringPlay: false,
                    isPersonal: true,
                    tooltipInfo: 'Hint',
                });
                assert.equal(stepUpdate.body.clickednodename, 'Renamed step');
            } finally {
                sdk.clearAuthToken();
                await contractServer.close();
            }
        },
    );

    await t.test(
        '6. Responses with unknown or omitted optional fields are read without errors',
        async () => {
            const contractServer = await startContractServer(spec);
            try {
                configureSdk(sdk, contractServer);

                const futureSequence = {
                    id: 7,
                    status: 'FUTURE_STATUS',
                    isIgnored: 'PENDING_REVIEW',
                    additionalParams: { ...FUTURE },
                    userclicknodesSet: [
                        {
                            id: 1,
                            status: 'ARCHIVED_BY_FUTURE_SERVER',
                            objectdata: JSON.stringify({
                                node: { nodeName: 'BUTTON' },
                                meta: { ...FUTURE },
                                ...FUTURE,
                            }),
                            ...FUTURE,
                        },
                    ],
                    sequenceVotes: [{ id: 1, voteKind: 'SUPER', ...FUTURE }],
                    ...FUTURE,
                };

                // Search and fetch: unknown fields kept, omitted fields stay omitted
                contractServer.queueResponses(
                    { body: [futureSequence, {}] },
                    { body: futureSequence },
                    { body: {} },
                    { body: [] },
                );
                const found = await sdk.fetchSearchResults({
                    domain: 'example.com',
                    page: 0,
                });
                assert.deepEqual(found, [futureSequence, {}]);
                assert.deepEqual(
                    await sdk.fetchRecord({
                        id: '7',
                        domain: 'example.com',
                    }),
                    futureSequence,
                );
                assert.deepEqual(
                    await sdk.fetchRecord({
                        id: '8',
                        domain: 'example.com',
                    }),
                    {},
                );
                assert.deepEqual(
                    await sdk.fetchSearchResults({
                        domain: 'example.com',
                        page: 0,
                    }),
                    [],
                );

                // Statuses and votes
                const futureStatuses = [
                    { id: 1, name: 'Published' },
                    {
                        id: 99,
                        name: 'QUARANTINED',
                        category: 'FUTURE_CATEGORY',
                        isActive: 'maybe',
                        ...FUTURE,
                    },
                ];
                contractServer.queueResponses(
                    { body: futureStatuses },
                    { body: { id: 1, voteKind: 'SUPER', ...FUTURE } },
                    { body: { id: 1 } },
                );
                assert.deepEqual(
                    await sdk.fetchStatuses({ category: 'futureCategory' }),
                    futureStatuses,
                );
                assert.deepEqual(await sdk.getVoteRecord({ id: 10 }), {
                    id: 1,
                    voteKind: 'SUPER',
                    ...FUTURE,
                });
                const vote = await sdk.vote({ id: 10 }, 'up');
                assert.equal(vote.status, 200);
                assert.deepEqual(vote.data, { id: 1 });

                // Recording calls
                const extra = { result: 'DEFERRED', ...FUTURE };
                contractServer.queueResponses(
                    { body: { id: 5, ...extra } },
                    { body: {} },
                    { body: { id: 7, ...extra } },
                    { body: { id: 7, ...extra } },
                    { body: { id: 7, ...extra } },
                    { body: { success: true, ...extra } },
                    { status: 204, rawBody: '' },
                );
                assert.deepEqual(await sdk.recordClicks({}), {
                    id: 5,
                    ...extra,
                });
                assert.deepEqual(await sdk.updateRecordClicks({ id: 5 }), {});
                assert.deepEqual(await sdk.recordSequence({}), {
                    id: 7,
                    ...extra,
                });
                assert.deepEqual(await sdk.updateRecording({ id: 7 }), {
                    id: 7,
                    ...extra,
                });
                assert.deepEqual(await sdk.deleteRecording({ id: 7 }), {
                    id: 7,
                    ...extra,
                });
                assert.deepEqual(await sdk.updateSequnceIndex(7), {
                    success: true,
                    ...extra,
                });
                assert.equal(
                    await sdk.userClick({ usersessionid: 'contract-user-id' }),
                    '',
                );

                // Orchestrated save: step then sequence responses carry extras
                contractServer.queueResponses(
                    { body: { id: 31, status: 'FUTURE', ...FUTURE } },
                    { body: futureSequence },
                );
                const saved = await sdk.finalSaveSequence(
                    { name: 'Create order', domain: 'example.com' },
                    [{ clickednodename: 'Save' }],
                );
                assert.deepEqual(saved.response, futureSequence);
                assert.deepEqual(saved.updatedRecordData, [
                    { id: 31, status: 'FUTURE', ...FUTURE },
                ]);

                // Step editing succeeds when the Server answers with anything
                contractServer.queueResponses(
                    { body: { id: 101, ...FUTURE } },
                    { body: { message: 'reindex queued', ...FUTURE } },
                );
                const stepSave = await sdk.saveStepChanges({
                    recordData: [{ id: 101, objectdata: '{}' }],
                    index: 0,
                    stepEditValue: 'Edited',
                    isUpdateMode: true,
                    recordingId: 101,
                });
                assert.equal(stepSave.success, true);
                assert.equal(stepSave.data[0].clickednodename, 'Edited');
            } finally {
                sdk.clearAuthToken();
                await contractServer.close();
            }
        },
    );
});
