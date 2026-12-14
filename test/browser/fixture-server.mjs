import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const AXIOS_ESM_PATH = path.join(
    ROOT_DIR,
    'node_modules/axios/dist/esm/axios.js',
);

const FIXTURE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>UDAN SDK Browser Fixture</title>
    <script type="importmap">
        {
            "imports": {
                "axios": "/vendor/axios.js"
            }
        }
    </script>
    <style>
        body {
            font-family: sans-serif;
            margin: 0;
            padding: 24px;
            min-height: 100vh;
            box-sizing: border-box;
        }
        .fixture-panel {
            border: 1px solid #d0d7de;
            border-radius: 8px;
            padding: 16px;
            max-width: 560px;
            background: #f6f8fa;
        }
        .fixture-row {
            margin-bottom: 12px;
        }
        .btn {
            cursor: pointer;
            padding: 8px 14px;
            border: 1px solid #0969da;
            background: #0969da;
            color: #ffffff;
            border-radius: 6px;
        }
        .corner-top-left {
            position: fixed;
            top: 8px;
            left: 8px;
        }
        .corner-bottom-right {
            position: fixed;
            bottom: 8px;
            right: 8px;
        }
        .center-target {
            margin: 120px auto;
            display: block;
        }
        iframe {
            width: 320px;
            height: 80px;
            border: 1px solid #ccc;
            margin-top: 12px;
        }
    </style>
</head>
<body>
    <button id="target-top-left" class="btn corner-top-left" type="button">
        Top Left Target
    </button>

    <div class="fixture-panel">
        <h1>UDAN SDK Browser Test Fixture</h1>
        <form id="fixture-form">
            <div class="fixture-row">
                <label for="username-input">Username</label>
                <input id="username-input" name="username" type="text" placeholder="Enter username" />
            </div>
            <div class="fixture-row">
                <label for="email-input">Email</label>
                <input id="email-input" name="email" type="email" placeholder="user@example.com" />
            </div>
            <div class="fixture-row">
                <label for="role-select">Role</label>
                <select id="role-select" name="role">
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                </select>
            </div>
            <div class="fixture-row">
                <label>
                    <input id="agree-checkbox" type="checkbox" />
                    Accept terms
                </label>
            </div>
            <div class="fixture-row">
                <button id="submit-btn" class="btn" type="button">Submit Order</button>
                <a id="docs-link" href="#docs">Read Guide</a>
            </div>
        </form>

        <div class="fixture-row">
            <button id="spawn-dynamic-btn" class="btn uda_exclude" type="button">
                Spawn Dynamic Action
            </button>
            <div id="spa-container"></div>
        </div>

        <div id="shadow-host"></div>

        <iframe id="fixture-iframe" title="Embedded Frame" src="/iframe-content.html"></iframe>
    </div>

    <button id="target-center" class="btn center-target" type="button">
        Center Tooltip Target
    </button>

    <button id="target-bottom-right" class="btn corner-bottom-right" type="button">
        Bottom Right Target
    </button>

    <div id="udan-react-root"></div>

    <script>
        const spawnBtn = document.getElementById('spawn-dynamic-btn');
        const spaContainer = document.getElementById('spa-container');
        spawnBtn.addEventListener('click', () => {
            if (!document.getElementById('dynamic-action-btn')) {
                const dyn = document.createElement('button');
                dyn.id = 'dynamic-action-btn';
                dyn.type = 'button';
                dyn.className = 'btn';
                dyn.textContent = 'Dynamic Action';
                spaContainer.appendChild(dyn);
            }
        });

        const shadowHost = document.getElementById('shadow-host');
        const pageShadow = shadowHost.attachShadow({ mode: 'open' });
        const shadowBtn = document.createElement('button');
        shadowBtn.id = 'shadow-btn';
        shadowBtn.type = 'button';
        shadowBtn.textContent = 'Shadow Action';
        shadowBtn.style.cursor = 'pointer';
        pageShadow.appendChild(shadowBtn);

        const udaRoot = document.getElementById('udan-react-root');
        udaRoot.attachShadow({ mode: 'open' });
    </script>
</body>
</html>`;

const IFRAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><title>Iframe Fixture</title></head>
<body>
    <button id="iframe-btn" type="button">Iframe Button</button>
</body>
</html>`;

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

function sendJson(res, status, data, origin = '*') {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers':
            'Authorization, UDAN-Realm, Content-Type, UDAN-SDK-Version, UDAN-Client',
        'Access-Control-Allow-Methods':
            'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    res.end(body);
}

function sendCorsHeaders(req) {
    return req.headers.origin || '*';
}

export async function startFixtureServer() {
    const requests = [];
    let nextFault = null;

    const server = http.createServer(async (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const pathname = reqUrl.pathname;
        const origin = sendCorsHeaders(req);

        if (pathname === '/' || pathname === '/index.html') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(FIXTURE_HTML);
            return;
        }

        if (pathname === '/iframe-content.html') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(IFRAME_HTML);
            return;
        }

        if (pathname === '/vendor/axios.js') {
            const code = fs.readFileSync(AXIOS_ESM_PATH, 'utf8');
            res.writeHead(200, {
                'Content-Type': 'application/javascript; charset=utf-8',
            });
            res.end(code);
            return;
        }

        if (pathname.startsWith('/dist/')) {
            const relPath = pathname.slice('/dist/'.length);
            const targetPath = path.resolve(DIST_DIR, relPath);
            if (
                !targetPath.startsWith(DIST_DIR + path.sep) ||
                !fs.existsSync(targetPath)
            ) {
                res.writeHead(404);
                res.end('Not Found');
                return;
            }
            const ext = path.extname(targetPath);
            const contentType =
                ext === '.mjs' || ext === '.js'
                    ? 'application/javascript; charset=utf-8'
                    : 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(fs.readFileSync(targetPath));
            return;
        }

        if (!pathname.startsWith('/api/')) {
            res.writeHead(404);
            res.end('Not Found');
            return;
        }

        const rawBody = await readBody(req);
        let parsedBody = rawBody;
        if (rawBody && req.headers['content-type']?.includes('json')) {
            try {
                parsedBody = JSON.parse(rawBody);
            } catch {
                parsedBody = rawBody;
            }
        }

        requests.push({
            method: req.method,
            path: pathname,
            query: Object.fromEntries(reqUrl.searchParams.entries()),
            headers: { ...req.headers },
            body: parsedBody,
        });

        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Methods':
                    'GET, POST, PUT, PATCH, DELETE, OPTIONS',
                'Access-Control-Allow-Headers':
                    'Authorization, UDAN-Realm, Content-Type, UDAN-SDK-Version, UDAN-Client',
                'Access-Control-Max-Age': '600',
            });
            res.end();
            return;
        }

        if (nextFault) {
            const fault = nextFault;
            nextFault = null;
            if (fault.delayMs) {
                await new Promise((r) => setTimeout(r, fault.delayMs));
            }
            if (fault.status) {
                sendJson(
                    res,
                    fault.status,
                    fault.body || { error: `Simulated HTTP ${fault.status}` },
                    origin,
                );
                return;
            }
        }

        const realm = req.headers['udan-realm'];
        if (!realm || !String(realm).trim()) {
            sendJson(
                res,
                400,
                { error: 'UDAN-Realm header is required' },
                origin,
            );
            return;
        }

        const publicPaths = new Set([
            '/api/user/getsessionkey',
            '/api/user/checkauthid',
            '/api/user/checkusersession',
        ]);
        if (!publicPaths.has(pathname)) {
            const auth = req.headers.authorization;
            if (!auth || !String(auth).startsWith('Bearer ')) {
                sendJson(res, 401, { error: 'Unauthorized' }, origin);
                return;
            }
        }

        if (req.method === 'POST' || req.method === 'PUT') {
            const ct = req.headers['content-type'] || '';
            if (!ct.includes('application/json')) {
                sendJson(
                    res,
                    415,
                    { error: 'Content-Type must be application/json' },
                    origin,
                );
                return;
            }
        }

        if (req.method === 'GET' && pathname === '/api/user/getsessionkey') {
            res.writeHead(200, {
                'Content-Type': 'text/plain; charset=utf-8',
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Headers':
                    'Authorization, UDAN-Realm, Content-Type, UDAN-SDK-Version, UDAN-Client',
            });
            res.end('mockSessionKey123456');
            return;
        }

        if (req.method === 'GET' && pathname === '/api/search/all') {
            const domain = reqUrl.searchParams.get('domain');
            const userSessionId = reqUrl.searchParams.get('userSessionId');
            if (!domain || !userSessionId) {
                sendJson(
                    res,
                    400,
                    { error: 'domain and userSessionId are required' },
                    origin,
                );
                return;
            }
            sendJson(
                res,
                200,
                [
                    {
                        id: 42,
                        name: 'Submit Order Flow',
                        domain,
                        usersessionid: userSessionId,
                        userclicknodelist: '101',
                        isValid: 1,
                        isIgnored: 0,
                        deleted: 0,
                        additionalParams: { status: '1' },
                        userclicknodesSet: [],
                    },
                ],
                origin,
            );
            return;
        }

        if (
            req.method === 'GET' &&
            pathname === '/api/search/withPermissions'
        ) {
            const domain = reqUrl.searchParams.get('domain');
            if (!domain) {
                sendJson(res, 400, { error: 'domain is required' }, origin);
                return;
            }
            sendJson(res, 200, [], origin);
            return;
        }

        if (
            req.method === 'GET' &&
            pathname.startsWith('/api/status/category/')
        ) {
            sendJson(
                res,
                200,
                [
                    {
                        id: 1,
                        name: 'Published',
                        category: 'sequenceList',
                        isActive: true,
                    },
                ],
                origin,
            );
            return;
        }

        if (
            req.method === 'POST' &&
            pathname === '/api/clickevents/clickednode'
        ) {
            sendJson(
                res,
                200,
                {
                    id: 101,
                    ...(typeof parsedBody === 'object' ? parsedBody : {}),
                },
                origin,
            );
            return;
        }

        if (
            req.method === 'POST' &&
            pathname === '/api/clickevents/recordsequencedata'
        ) {
            sendJson(
                res,
                200,
                {
                    id: 201,
                    ...(typeof parsedBody === 'object' ? parsedBody : {}),
                },
                origin,
            );
            return;
        }

        if (req.method === 'PUT' && pathname === '/api/clickevents/userclick') {
            res.writeHead(204, {
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Headers':
                    'Authorization, UDAN-Realm, Content-Type, UDAN-SDK-Version, UDAN-Client',
            });
            res.end();
            return;
        }

        if (req.method === 'POST' && pathname === '/api/votes') {
            if (
                !parsedBody ||
                typeof parsedBody !== 'object' ||
                !parsedBody.sequenceid
            ) {
                sendJson(res, 400, { error: 'sequenceid is required' }, origin);
                return;
            }
            sendJson(
                res,
                200,
                {
                    id: parsedBody.sequenceid,
                    name: 'Submit Order Flow',
                    sequenceVotes: [parsedBody],
                },
                origin,
            );
            return;
        }

        sendJson(res, 404, { error: `Unhandled route ${pathname}` }, origin);
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const baseUrl = `http://localhost:${address.port}`;
    const apiOrigin = `http://127.0.0.1:${address.port}`;

    return {
        baseUrl,
        apiBaseUrl: `${apiOrigin}/api`,
        requests,
        resetRequests() {
            requests.length = 0;
        },
        setNextFault(fault) {
            nextFault = fault;
        },
        async close() {
            await new Promise((resolve) => server.close(resolve));
        },
    };
}
