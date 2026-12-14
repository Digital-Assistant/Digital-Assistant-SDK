/**
 * @jest-environment node
 */
// Production builds run terser with drop_console (webpack.config.js). The
// deprecation warning must still be there afterwards.
import { readFileSync } from 'fs';
import { join } from 'path';
import { minify } from 'terser';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';

const minifyForProduction = async (source: string): Promise<string> => {
    const { outputText } = transpileModule(source, {
        compilerOptions: {
            module: ModuleKind.CommonJS,
            target: ScriptTarget.ES2020,
        },
    });
    const { code } = await minify(outputText, {
        compress: { drop_console: true },
    });
    return code as string;
};

const load = (code: string): typeof import('../serverNotices') => {
    const exports = {} as typeof import('../serverNotices');
    new Function('exports', 'require', code)(exports, () => ({
        trigger: () => {},
    }));
    return exports;
};

describe('Production build', () => {
    afterEach(() => jest.restoreAllMocks());

    it('drops ordinary console calls', async () => {
        const code = await minifyForProduction(
            'export const f = () => console.warn("dropped");',
        );

        expect(code).not.toContain('dropped');
    });

    it('keeps the deprecation warning', async () => {
        const source = readFileSync(
            join(__dirname, '..', 'serverNotices.ts'),
            'utf8',
        );
        const { noteDeprecation } = load(await minifyForProduction(source));
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        noteDeprecation({ sunset: 'soon' });

        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining('Sunset: soon'),
        );
    });
});
