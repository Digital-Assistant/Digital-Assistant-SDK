// webpack.config.js
/**
 * Webpack Configuration for @udan/digital-assistant-sdk
 *
 * This configuration handles building the library for both ESM (ECMAScript Modules)
 * and CJS (CommonJS) targets. It includes optimizations for build speed and
 * debugging experience.
 */

const fs = require('fs');
const path = require('path');
const TerserPlugin = require('terser-webpack-plugin');
const webpack = require('webpack');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');
const Dotenv = require('dotenv-webpack');
const pkg = require('./package.json');

module.exports = (env, argv) => {
    const isProduction = argv.mode === 'production';

    // Determine environment file path based on build environment
    const envFile =
        './environments/' +
        (env && env.build ? `${env.build}.env` : 'local.env');

    /**
     * Externals Configuration
     *
     * We only externalize `peerDependencies` (e.g., react, axios) to avoid bundling them.
     * Regular `dependencies` (including polyfills like stream-browserify) are BUNDLED
     * to ensure the library works "out of the box" in browser environments without
     * requiring the host application to provide node polyfills.
     */
    const externals = [...Object.keys(pkg.peerDependencies || {})].reduce(
        (acc, key) => {
            acc[key] = key;
            return acc;
        },
        {},
    );

    /**
     * Common Configuration
     * Shared settings between ESM and CJS builds.
     */
    const commonConfig = {
        mode: argv.mode,
        // Use 'inline-source-map' for development to embed maps directly in the file.
        // This ensures the host application can always find the source map.
        devtool: isProduction ? false : 'inline-source-map',
        resolve: {
            extensions: ['.tsx', '.ts', '.js'],
            // Polyfills for Node.js core modules required by some dependencies
            fallback: {
                fs: false,
                http: require.resolve('stream-http'),
                https: require.resolve('https-browserify'),
                stream: require.resolve('stream-browserify'),
                zlib: require.resolve('browserify-zlib'),
                buffer: require.resolve('buffer/'),
                path: require.resolve('path-browserify'),
                os: require.resolve('os-browserify/browser'),
                assert: require.resolve('assert/'),
                'process/browser': require.resolve('process/browser'),
            },
        },
        module: {
            rules: [
                // TypeScript Loader
                {
                    test: /\.ts$/,
                    use: [
                        {
                            loader: 'ts-loader',
                            options: {
                                // transpileOnly: true speeds up build by skipping type checking
                                // Type checking is handled by ForkTsCheckerWebpackPlugin
                                // DISABLED for debugging: transpileOnly can interfere with source maps
                                transpileOnly: false,
                                configFile: 'tsconfig.build.json',
                                compilerOptions: {
                                    sourceMap: true,
                                },
                            },
                        },
                    ],
                    exclude: /node_modules/,
                },
                // Source Map Loader
                // Extracts source maps from existing library files (node_modules)
                {
                    test: /\.js$/,
                    enforce: 'pre',
                    use: ['source-map-loader'],
                    exclude: /node_modules\/parse-domain/, // Exclude problematic packages
                },
                // Handle domjson legacy dependency (implicit `this`)
                {
                    test: require.resolve('domjson'),
                    loader: 'imports-loader',
                    options: {
                        wrapper: 'window',
                    },
                },
            ],
        },

        plugins: [
            // Provide global variables for browser environments
            new webpack.ProvidePlugin({
                process: 'process/browser',
            }),
            // The version the SDK sends as UDAN-SDK-Version
            new webpack.DefinePlugin({
                __UDAN_SDK_VERSION__: JSON.stringify(pkg.version),
            }),
            // Run type checking in a separate process for faster builds
            new ForkTsCheckerWebpackPlugin({
                typescript: { configFile: 'tsconfig.build.json' },
            }),
            // Load environment variables from .env files
            new Dotenv({
                path: `${envFile}`,
                safe: true,
                allowEmptyValues: true,
                systemvars: false,
                silent: true,
                defaults: false,
                ignoreStub: true,
            }),
            // Disable code splitting to prevent "lazy import" issues in consuming apps
            new webpack.optimize.LimitChunkCountPlugin({
                maxChunks: 1,
            }),
            // Restrict dynamic import contexts to .js files to prevent .d.ts bundling issues in consumers
            new webpack.ContextReplacementPlugin(/./, (context) => {
                if (
                    context.regExp &&
                    context.regExp.toString().includes('^\\.\\/.*$')
                ) {
                    context.regExp = /^\.\/.*\.js$/;
                }
            }),
        ],
        optimization: {
            minimize: isProduction,
            minimizer: [
                new TerserPlugin({
                    terserOptions: { compress: { drop_console: isProduction } },
                }),
            ],
            splitChunks: false,
        },
        // Filesystem cache speeds up dev rebuilds. Production builds skip it: a cache hit
        // restores the bundles but not ts-loader's emitted .d.ts files.
        cache: isProduction ? false : { type: 'filesystem' },
        externals,
    };

    /**
     * ESM Build Configuration
     * Output: dist/index.esm.mjs (+ dist/index.d.mts)
     * Format: Module (ESM). The .mjs extension makes Node and publint read the file as ESM
     * without a "type" field; index.d.mts re-exports the CJS-typed index.d.ts so attw sees ESM types.
     */
    const esmConfig = {
        ...commonConfig,
        entry: './src/index.ts',
        output: {
            path: path.resolve(__dirname, 'dist'),
            filename: 'index.esm.mjs',
            module: true,
            library: { type: 'module' },
            // clean: false to prevent deleting CJS build if running in parallel/sequence
            clean: false,
            // Ensure unique file paths in debugger (e.g. webpack://@udan/digital-assistant-sdk/src/index.ts)
            devtoolModuleFilenameTemplate: (info) => {
                return `webpack://@udan/digital-assistant-sdk/${info.resourcePath.replace(/^\.\//, '')}`;
            },
        },
        experiments: { outputModule: true },
        plugins: [
            ...commonConfig.plugins,
            {
                apply: (compiler) => {
                    compiler.hooks.afterEmit.tap('WriteEsmTypes', () => {
                        fs.writeFileSync(
                            path.resolve(__dirname, 'dist/index.d.mts'),
                            'export * from "./index.js";\n',
                        );
                    });
                },
            },
        ],
    };

    /**
     * CJS Build Configuration
     * Output: dist/index.cjs.js
     * Format: CommonJS
     */
    const cjsConfig = {
        ...commonConfig,
        entry: './src/index.ts',
        output: {
            path: path.resolve(__dirname, 'dist'),
            filename: 'index.cjs.js',
            library: { type: 'commonjs' },
            clean: false,
            devtoolModuleFilenameTemplate: (info) => {
                return `webpack://@udan/digital-assistant-sdk/${info.resourcePath.replace(/^\.\//, '')}`;
            },
        },
    };

    /**
     * Builds of the `browser-env` entry (docs/adr/0009-browser-env-entry.md).
     * Outputs: dist/browser-env.esm.mjs (+ dist/browser-env.d.mts) and dist/browser-env.cjs.js
     */
    const browserEnvEsmConfig = {
        ...esmConfig,
        entry: './src/browser-env.ts',
        output: { ...esmConfig.output, filename: 'browser-env.esm.mjs' },
        plugins: [
            ...commonConfig.plugins,
            {
                apply: (compiler) => {
                    compiler.hooks.afterEmit.tap(
                        'WriteBrowserEnvEsmTypes',
                        () => {
                            fs.writeFileSync(
                                path.resolve(
                                    __dirname,
                                    'dist/browser-env.d.mts',
                                ),
                                'export * from "./browser-env.js";\n',
                            );
                        },
                    );
                },
            },
        ],
    };

    const browserEnvCjsConfig = {
        ...cjsConfig,
        entry: './src/browser-env.ts',
        output: { ...cjsConfig.output, filename: 'browser-env.cjs.js' },
    };

    return [esmConfig, cjsConfig, browserEnvEsmConfig, browserEnvCjsConfig];
};
