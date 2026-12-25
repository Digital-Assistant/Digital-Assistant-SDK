#!/usr/bin/env node
// Checks the built `browser-env` bundles (ESM and CommonJS). It fails if a file
//   - is 20,480 bytes or more;
//   - holds the name of a part of the SDK that must not be in it;
//   - does not export exactly checkBrowser, checkScreenSize and getBrowserVar;
//   - adds a key to globalThis when it loads, without or with a `window`.
// Run it on a production build: a development build has inline source maps.
//
// Usage: node scripts/ci/check-browser-env.mjs [--dist=<dir>]
//   --dist  build output directory (default: dist)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SCRIPT), '..', '..');

const BUNDLES = ['browser-env.esm.mjs', 'browser-env.cjs.js'];
const SIZE_LIMIT = 20480;
// Not "react": detect-browser holds "react-native".
const FORBIDDEN = [
    'winston',
    'redux',
    'i18next',
    'keycloak',
    'udaUserData',
    'UDAGlobalConfig',
];
const EXPORTS = ['checkBrowser', 'checkScreenSize', 'getBrowserVar'];

// Runs in its own process, so that one bundle cannot hide the keys of another.
async function load(file, withWindow) {
    if (withWindow) {
        globalThis.window = globalThis;
        globalThis.self = globalThis;
    }
    const before = new Set(Reflect.ownKeys(globalThis));
    const exported = file.endsWith('.mjs')
        ? await import(pathToFileURL(file).href)
        : createRequire(import.meta.url)(file);
    const added = Reflect.ownKeys(globalThis)
        .filter((key) => !before.has(key))
        .map(String);
    console.log(JSON.stringify({ names: Object.keys(exported).sort(), added }));
}

function checkBundle(file) {
    if (!existsSync(file)) return ['not found; run the build first'];
    const errors = [];

    const { size } = statSync(file);
    if (size >= SIZE_LIMIT) {
        errors.push(
            `size is ${size} bytes; it must be less than ${SIZE_LIMIT}`,
        );
    }

    const code = readFileSync(file, 'utf8').toLowerCase();
    for (const word of FORBIDDEN) {
        if (code.includes(word.toLowerCase())) {
            errors.push(`holds the forbidden word "${word}"`);
        }
    }

    for (const mode of ['--load', '--load-with-window']) {
        try {
            const output = execFileSync(
                process.execPath,
                [SCRIPT, `${mode}=${file}`],
                { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
            );
            const { names, added } = JSON.parse(
                output.trim().split('\n').pop(),
            );
            if (names.join() !== EXPORTS.join()) {
                errors.push(
                    `${mode}: exports [${names.join(', ')}]; expected [${EXPORTS.join(', ')}]`,
                );
            }
            if (added.length > 0) {
                errors.push(
                    `${mode}: adds keys to globalThis: ${added.join(', ')}`,
                );
            }
        } catch (error) {
            errors.push(`${mode}: cannot be loaded: ${error.message}`);
        }
    }

    return errors;
}

function main(argv) {
    let dist = 'dist';
    for (const arg of argv) {
        if (!arg.startsWith('--dist=')) {
            console.error(
                `check-browser-env: unknown argument "${arg}"; use --dist=<dir>`,
            );
            return 2;
        }
        dist = arg.slice('--dist='.length);
    }

    const gha = Boolean(process.env.GITHUB_ACTIONS);
    let failures = 0;
    for (const name of BUNDLES) {
        const file = resolve(ROOT, dist, name);
        const errors = checkBundle(file);
        for (const error of errors) {
            const message = `${name}: ${error}`;
            console.error(gha ? `::error::${message}` : `error: ${message}`);
        }
        failures += errors.length;
        if (errors.length === 0) {
            console.log(`${name}: ${statSync(file).size} bytes`);
        }
    }

    if (failures > 0) {
        console.error(`check-browser-env: ${failures} error(s) for ${dist}/.`);
        return 1;
    }
    console.log(`check-browser-env: OK for ${dist}/.`);
    return 0;
}

const [, loadMode, loadFile] =
    /^(--load|--load-with-window)=(.+)$/.exec(process.argv[2] ?? '') ?? [];
if (loadMode) {
    await load(loadFile, loadMode === '--load-with-window');
} else {
    process.exitCode = main(process.argv.slice(2));
}
