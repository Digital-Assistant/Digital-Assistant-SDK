import { compareNodes } from '../compareNodes';
import { nodeConfig } from '../nodeConfig';
import { searchNodes } from '../searchNodes';
import * as domJSON from 'domjson';

jest.mock('domjson', () => ({
    toJSON: jest.fn(),
}));

describe('compareNodes', () => {
    beforeEach(() => {
        (window as any).udaSpecialNodes = {
            ignoreDuringCompare: {
                attributes: [],
            },
        };
        (window as any).UDAGlobalConfig = {
            enableForAllDomains: false,
        };
    });

    it('should return a full match for identical nodes', () => {
        const node1 = { a: 1, b: 'test' };
        const node2 = { a: 1, b: 'test' };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(result.count);
        expect(result.unmatched).toHaveLength(0);
    });

    it('should return a partial match for similar nodes', () => {
        const node1 = { a: 1, b: 'test' };
        const node2 = { a: 1, b: 'testing' };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(1);
        expect(result.unmatched).toHaveLength(1);
    });

    it('should handle nested objects and count childNodes', () => {
        const node1 = { a: 1, nested: { c: 3 }, childNodes: [{ tag: 'span' }] };
        const node2 = { a: 1, nested: { c: 3 }, childNodes: [{ tag: 'span' }] };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(result.count);
        expect(result.innerChildNodes).toBe(1);
    });

    it('should use Jaro-Winkler for className', () => {
        const node1 = { className: 'test-class-one' };
        const node2 = { className: 'test-class-two' };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(1);
    });

    it('should record unmatched className when normalized values differ significantly', () => {
        const node1 = { class: 'btn primary disabled' };
        const node2 = { class: 'modal footer writeInput' };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(0);
        expect(result.unmatched).toHaveLength(1);
        expect(result.unmatched[0]).toEqual({
            key: 'class',
            compareNodeValues: 'btn primary',
            recordedNodeValues: 'modal footer',
        });
    });

    it('should never mutate class or className on recordedNode or compareNode across candidate iterations', () => {
        const recordedNode = {
            class: 'btn-primary ng-star-inserted disabled writeInput undefined',
            className: 'nav-item ng-star-inserted disabled',
        };
        const candidateA = {
            class: 'btn-primary disabled',
            className: 'nav-item writeInput',
        };
        const candidateB = {
            class: 'other-class ng-star-inserted',
            className: 'other-nav undefined',
        };

        const recordedSnapshot = { ...recordedNode };
        const candidateASnapshot = { ...candidateA };
        const candidateBSnapshot = { ...candidateB };

        const firstResult = compareNodes(candidateA, recordedNode);
        const secondResult = compareNodes(candidateB, recordedNode);

        expect(firstResult.matched).toBe(2);
        expect(secondResult.unmatched).toHaveLength(2);
        expect(recordedNode).toEqual(recordedSnapshot);
        expect(candidateA).toEqual(candidateASnapshot);
        expect(candidateB).toEqual(candidateBSnapshot);
    });

    it('should give extra weight to innerText matches', () => {
        const node1 = { innerText: 'hello' };
        const node2 = { innerText: 'hello' };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(1 + nodeConfig.innerTextWeight);
        expect(result.innerTextFlag).toBe(true);
    });

    it('should handle the isPersonalNode flag', () => {
        const node1 = { innerText: 'some text', src: 'image.png' };
        const node2 = { innerText: 'different text', src: 'other.png' };
        const result = compareNodes(node1, node2, true);
        expect(result.matched).toBe(2 + nodeConfig.innerTextWeight);
    });

    it('should ignore specified attributes and framework dynamic attributes', () => {
        (window as any).udaSpecialNodes.ignoreDuringCompare.attributes.push(
            'style',
        );
        const node1 = {
            style: 'color: red',
            '_ngcontent-abc': '',
            jQuery123: '1',
            __zone_symbol__click: true,
            a: 1,
        };
        const node2 = {
            style: 'color: blue',
            '_ngcontent-xyz': '',
            jQuery456: '2',
            __zone_symbol__click: false,
            a: 1,
        };
        const result = compareNodes(node1, node2);
        expect(result.count).toBe(1);
        expect(result.matched).toBe(1);
    });

    it('should allow partial href matches and fuzzy id/name matches', () => {
        const node1 = {
            href: '/dashboard',
            id: 'submit-button-primary',
            name: 'user_email_address',
        };
        const node2 = {
            href: 'https://example.com/dashboard',
            id: 'submit-button-primari',
            name: 'user_email_addres',
        };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(3);
    });

    it('should handle missing innerText/outerText on candidate node', () => {
        expect(compareNodes({}, { innerText: '   ' }).matched).toBe(1);
        expect(compareNodes({}, { outerText: 'null' }).matched).toBe(1);
        expect(compareNodes({}, { innerText: 'Hello' }, true).matched).toBe(1);

        const unmatched = compareNodes({}, { innerText: 'Hello' }, false);
        expect(unmatched.matched).toBe(0);
        expect(unmatched.unmatched).toHaveLength(1);
    });

    it('should ignore domain URL attributes when enableForAllDomains is true', () => {
        (window as any).UDAGlobalConfig = { enableForAllDomains: true };
        const node1 = {
            origin: 'https://qa.example.com',
            hostname: 'qa.example.com',
        };
        const node2 = {
            origin: 'https://prod.example.com',
            hostname: 'prod.example.com',
        };
        const result = compareNodes(node1, node2);
        expect(result.matched).toBe(2);
    });

    it('should not throw when window.UDAGlobalConfig is undefined', () => {
        delete (window as any).UDAGlobalConfig;
        const result = compareNodes(
            { origin: 'https://a.example' },
            { origin: 'https://b.example' },
        );
        expect(result.unmatched).toHaveLength(1);
    });

    describe('ignore list resolution', () => {
        const recorded = {
            title: 'Save changes',
            innerText: 'Save',
            offsetWidth: 0,
            clientHeight: 0,
            scrollTop: 0,
        };
        const setSpecialNodes = (value: unknown): void => {
            Object.defineProperty(window, 'udaSpecialNodes', {
                value,
                writable: true,
                configurable: true,
            });
        };
        const keysOf = (result: { unmatched: { key: string }[] }) =>
            result.unmatched.map((u) => u.key).sort();

        it('ignores layout attributes when window.udaSpecialNodes is unset', () => {
            setSpecialNodes(undefined);
            const result = compareNodes(
                {
                    ...recorded,
                    offsetWidth: 120,
                    clientHeight: 30,
                    scrollTop: 5,
                },
                recorded,
            );
            expect(keysOf(result)).toEqual([]);
        });

        it('ignores layout attributes when the window list has no attributes', () => {
            setSpecialNodes({});
            const result = compareNodes(
                { ...recorded, offsetWidth: 120 },
                recorded,
            );
            expect(keysOf(result)).toEqual([]);
        });

        it('still counts a different identifying attribute or text as a mismatch when unset', () => {
            setSpecialNodes(undefined);
            const result = compareNodes(
                {
                    title: 'qqqq xxxx',
                    innerText: 'Cancel',
                    offsetWidth: 120,
                    clientHeight: 0,
                    scrollTop: 0,
                },
                recorded,
            );
            expect(keysOf(result)).toEqual(['innerText', 'title']);
        });

        it('merges a loaded window list with the bundled one', () => {
            setSpecialNodes({
                ignoreDuringCompare: { attributes: ['title'] },
            });
            const result = compareNodes(
                { ...recorded, title: 'other', offsetWidth: 120 },
                recorded,
            );
            expect(keysOf(result)).toEqual([]);

            const withTextDiff = compareNodes(
                {
                    ...recorded,
                    title: 'other',
                    offsetWidth: 120,
                    innerText: 'Cancel',
                },
                recorded,
            );
            expect(keysOf(withTextDiff)).toEqual(['innerText']);
        });
    });

    describe('Step 1 TDD playback matching fixes', () => {
        it('matches a 0-child leaf exact match via searchNodes while rejecting a 5-attribute mismatch', async () => {
            const exactIcon = document.createElement('i');
            exactIcon.className = 'icon-edit';
            exactIcon.title = 'Edit Profile';
            exactIcon.id = 'edit-a';
            exactIcon.setAttribute('name', 'edit');
            exactIcon.setAttribute('role', 'button');

            const mismatchedIcon = document.createElement('i');
            mismatchedIcon.className = 'icon-delete';
            mismatchedIcon.title = 'Delete Profile';
            mismatchedIcon.id = 'del-z';
            mismatchedIcon.setAttribute('name', 'delete');
            mismatchedIcon.setAttribute('role', 'img');

            const makeLeafSnapshot = (el: HTMLElement) => ({
                nodeName: 'I',
                className: el.className,
                title: el.title,
                id: el.id,
                name: el.getAttribute('name'),
                role: el.getAttribute('role'),
                innerText: '',
                childNodes: [],
            });

            const exactSnapshot = makeLeafSnapshot(exactIcon);
            const exactScore = compareNodes(exactSnapshot, {
                ...exactSnapshot,
            });
            expect(exactScore.matched).toBe(exactScore.count);

            const toJsonSpy = jest
                .spyOn(domJSON, 'toJSON')
                .mockImplementation((node: unknown) => ({
                    node: makeLeafSnapshot(node as HTMLElement),
                }));

            try {
                const recordedNode = {
                    index: 0,
                    node: {
                        objectdata: JSON.stringify({
                            node: exactSnapshot,
                            meta: {},
                        }),
                        clickednodename: 'Edit Profile',
                    },
                };

                // Exact 0-child leaf must pass isCandidateScoreMatch inside searchNodes
                const exactResult = await searchNodes(recordedNode, [
                    { node: exactIcon },
                ]);
                expect(exactResult).toBe(exactIcon);

                // 5-attribute mismatch on a 0-child leaf must fail isCandidateScoreMatch
                const mismatchResult = await searchNodes(recordedNode, [
                    { node: mismatchedIcon },
                ]);
                expect(mismatchResult).toBeNull();
            } finally {
                toJsonSpy.mockRestore();
            }
        });

        it('computes innerChildNodes from the recorded node rather than candidate children', () => {
            const recordedNode = {
                nodeName: 'DIV',
                innerText: 'Save',
                childNodes: [{ nodeName: '#text', nodeValue: 'Save' }],
            };
            const inflatedCandidate = {
                nodeName: 'DIV',
                innerText: 'Save',
                childNodes: Array.from({ length: 10 }, () => ({
                    nodeName: '#text',
                    nodeValue: 'Save',
                })),
            };

            const result = compareNodes(inflatedCandidate, recordedNode);
            expect(result.innerChildNodes).toBe(1);
        });

        it('ignores dynamic childNodes and option-derived volatile properties on <SELECT> elements while preserving name/id discrimination', () => {
            const recordedSelect = {
                nodeName: 'SELECT',
                name: 'country',
                id: 'country-select',
                innerText: 'US\nCA',
                outerText: 'US\nCA',
                textContent: 'USCA',
                childElementCount: 2,
                length: 2,
                selectedIndex: 0,
                value: 'US',
                options: ['US', 'CA'],
                selectedOptions: ['US'],
                childNodes: [
                    { nodeName: 'OPTION', value: 'US' },
                    { nodeName: 'OPTION', value: 'CA' },
                ],
                attributes: { name: 'country', id: 'country-select' },
            };
            const updatedSelect = {
                nodeName: 'SELECT',
                name: 'country',
                id: 'country-select',
                innerText: 'US\nCA\nUK\nDE\nFR\nJP\nIN',
                outerText: 'US\nCA\nUK\nDE\nFR\nJP\nIN',
                textContent: 'USCAUKDEFRJPIN',
                childElementCount: 7,
                length: 7,
                selectedIndex: 3,
                value: 'DE',
                options: ['US', 'CA', 'UK', 'DE', 'FR', 'JP', 'IN'],
                selectedOptions: ['DE'],
                childNodes: [
                    { nodeName: 'OPTION', value: 'US' },
                    { nodeName: 'OPTION', value: 'CA' },
                    { nodeName: 'OPTION', value: 'UK' },
                    { nodeName: 'OPTION', value: 'DE' },
                    { nodeName: 'OPTION', value: 'FR' },
                    { nodeName: 'OPTION', value: 'JP' },
                    { nodeName: 'OPTION', value: 'IN' },
                ],
                attributes: { name: 'country', id: 'country-select' },
            };

            const matchedResult = compareNodes(updatedSelect, recordedSelect);
            expect(matchedResult.unmatched).toEqual([]);
            expect(matchedResult.matched).toBe(matchedResult.count);

            const differentSelect = {
                ...updatedSelect,
                name: 'currency',
                id: 'currency-select',
                attributes: { name: 'currency', id: 'currency-select' },
            };
            const mismatchedResult = compareNodes(
                differentSelect,
                recordedSelect,
            );
            expect(mismatchedResult.matched).toBeLessThan(
                mismatchedResult.count,
            );
            expect(
                mismatchedResult.unmatched.map((u: { key: string }) => u.key),
            ).toEqual(expect.arrayContaining(['name', 'id']));
        });

        it('does not count sequential IDs (mat-input-1 vs mat-input-2) as matched', () => {
            const result = compareNodes(
                { id: 'mat-input-1' },
                { id: 'mat-input-2' },
            );
            expect(result.matched).toBe(0);
        });

        it('applies case-insensitive ignore list and merges window.udaSpecialNodes with bundled specialNodes', () => {
            const recorded = {
                nodeName: 'BUTTON',
                tabIndex: 0,
                ariaLabel: 'Save',
                ariaSelected: 'false',
                ariaChecked: 'false',
                ariaHidden: 'true',
                isContentEditable: false,
                __reactFiber$abc: { tag: 5 },
                __ngContext__: 1,
                offsetWidth: 100,
                'data-custom-ignore': 'v1',
            };
            const candidate = {
                nodeName: 'BUTTON',
                tabIndex: 1,
                ariaLabel: 'Save',
                ariaSelected: 'true',
                ariaChecked: 'true',
                ariaHidden: 'false',
                isContentEditable: true,
                __reactFiber$abc: { tag: 9 },
                __ngContext__: 2,
                offsetWidth: 240,
                'data-custom-ignore': 'v2',
            };

            // When window.udaSpecialNodes only specifies one custom attr, default ignored attrs must still be ignored
            Object.defineProperty(window, 'udaSpecialNodes', {
                value: {
                    ignoreDuringCompare: {
                        attributes: ['data-custom-ignore'],
                    },
                },
                writable: true,
                configurable: true,
            });

            const result = compareNodes(candidate, recorded);
            expect(result.unmatched).toEqual([]);
            expect(result.matched).toBe(result.count);

            const iconButtonA = {
                nodeName: 'BUTTON',
                ariaLabel: 'Edit item',
                attributes: { 'aria-label': 'Edit item' },
            };
            const iconButtonB = {
                nodeName: 'BUTTON',
                ariaLabel: 'Delete item',
                attributes: { 'aria-label': 'Delete item' },
            };
            const iconResult = compareNodes(iconButtonB, iconButtonA);
            expect(
                iconResult.unmatched.map((u: { key: string }) => u.key),
            ).toEqual(['ariaLabel', 'aria-label']);
        });

        it('does not treat null or undefined innerText as non-empty string innerText match', () => {
            const nullResult = compareNodes(
                { innerText: null },
                { innerText: null },
            );
            expect(nullResult.innerTextFlag).toBe(false);
            expect(nullResult.count).toBe(1);
            expect(nullResult.matched).toBe(1);
            expect(nullResult.unmatched).toEqual([]);

            const undefinedResult = compareNodes(
                { innerText: undefined },
                { innerText: undefined },
            );
            expect(undefinedResult.innerTextFlag).toBe(false);
            expect(undefinedResult.count).toBe(1);
            expect(undefinedResult.matched).toBe(1);
            expect(undefinedResult.unmatched).toEqual([]);
        });

        it('preserves matched === count invariant for non-empty innerText matches and personal nodes while weighting innerText mismatches', () => {
            const matchedText = compareNodes(
                { innerText: 'Save' },
                { innerText: 'Save' },
            );
            expect(matchedText.count).toBe(1 + nodeConfig.innerTextWeight);
            expect(matchedText.matched).toBe(1 + nodeConfig.innerTextWeight);
            expect(matchedText.innerTextFlag).toBe(true);

            const mismatchedText = compareNodes(
                { innerText: 'Cancel' },
                { innerText: 'Save' },
            );
            expect(mismatchedText.count).toBe(1 + nodeConfig.innerTextWeight);
            expect(mismatchedText.matched).toBe(0);
            expect(mismatchedText.innerTextFlag).toBe(false);

            const personal = compareNodes(
                { innerText: 'Alice', src: 'a.png' },
                { innerText: 'Bob', src: 'b.png' },
                true,
            );
            expect(personal.matched).toBe(personal.count);
        });

        it('rejects sequential name and mid-string numeric ID collisions and records them as unmatched', () => {
            const seqName = compareNodes(
                { name: 'row-btn-1' },
                { name: 'row-btn-2' },
            );
            expect(seqName.matched).toBe(0);
            expect(seqName.unmatched).toHaveLength(1);

            const midNumId = compareNodes(
                { id: 'row-1-col-2' },
                { id: 'row-1-col-3' },
            );
            expect(midNumId.matched).toBe(0);
            expect(midNumId.unmatched).toHaveLength(1);
        });

        it('ignores framework prefixes and case-insensitive window ignore attributes', () => {
            Object.defineProperty(window, 'udaSpecialNodes', {
                value: {
                    ignoreDuringCompare: {
                        attributes: ['DATA-CUSTOM-ATTR'],
                    },
                },
                writable: true,
                configurable: true,
            });
            const result = compareNodes(
                {
                    nodeName: 'DIV',
                    __reactProps$123: { a: 1 },
                    __vue__: { b: 1 },
                    '_nghost-xyz': '',
                    'data-custom-attr': 'v1',
                },
                {
                    nodeName: 'DIV',
                    __reactProps$123: { a: 2 },
                    __vue__: { b: 2 },
                    '_nghost-xyz': 'x',
                    'data-custom-attr': 'v2',
                },
            );
            expect(result.unmatched).toEqual([]);
            expect(result.matched).toBe(result.count);
        });
    });
});
