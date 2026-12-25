/**
 * @jest-environment node
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const SRC = path.resolve(__dirname, '..');

// `browser-env` is a separate bundle. A consumer of both entries has two copies
// of every module that both reach. That is harmless only for the modules below:
// they hold no token, session name, config, store or logger. Do not add one that
// does. See docs/adr/0009-browser-env-entry.md.
const ALLOWED_IMPORTS = [
    'browser-env.ts',
    'detect-browser',
    'util/browser/checkBrowser.ts',
    'util/screen/checkScreenSizeCore.ts',
    'util/screen/getScreenSize.ts',
    'util/storage/detect.ts',
];

/** Specifiers left after compilation, so type-only imports do not count. */
const runtimeImports = (file: string): string[] => {
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        fileName: file,
        compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2020,
        },
    });
    const specifiers: string[] = [];
    const visit = (node: ts.Node): void => {
        let specifier: ts.Node | undefined;
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
            specifier = node.moduleSpecifier;
        } else if (
            ts.isCallExpression(node) &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                node.expression.getText() === 'require')
        ) {
            specifier = node.arguments[0];
        }
        if (specifier) {
            specifiers.push(
                ts.isStringLiteralLike(specifier)
                    ? specifier.text
                    : `not a fixed name: ${specifier.getText()}`,
            );
        }
        ts.forEachChild(node, visit);
    };
    visit(
        ts.createSourceFile(
            `${file}.js`,
            outputText,
            ts.ScriptTarget.ES2020,
            true,
        ),
    );
    return specifiers;
};

const resolveRelative = (from: string, specifier: string): string => {
    const base = path.resolve(path.dirname(from), specifier);
    const candidates = [`${base}.ts`, `${base}.js`, `${base}/index.ts`, base];
    return (
        candidates.find(
            (candidate) =>
                fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
        ) ?? base
    );
};

const reachableImports = (entry: string): string[] => {
    const seen = new Set<string>();
    const visit = (file: string): void => {
        const name = path.relative(SRC, file).split(path.sep).join('/');
        if (seen.has(name)) return;
        seen.add(name);
        if (!fs.existsSync(file)) return;
        for (const specifier of runtimeImports(file)) {
            if (specifier.startsWith('.')) {
                visit(resolveRelative(file, specifier));
            } else {
                seen.add(specifier);
            }
        }
    };
    visit(entry);
    return [...seen].sort();
};

describe('browser-env imports', () => {
    it('reaches only the modules that are safe to bundle twice', () => {
        expect(reachableImports(path.join(SRC, 'browser-env.ts'))).toEqual(
            ALLOWED_IMPORTS,
        );
    });
});
