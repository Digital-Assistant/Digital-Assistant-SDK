import { compareNodes } from '../compareNodes';
import { nodeConfig } from '../nodeConfig';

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
            id: 'submit-button-1',
            name: 'user_email_1',
        };
        const node2 = {
            href: 'https://example.com/dashboard',
            id: 'submit-button-2',
            name: 'user_email_2',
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

        it('uses a loaded window list instead of the bundled one', () => {
            setSpecialNodes({
                ignoreDuringCompare: { attributes: ['title'] },
            });
            const result = compareNodes(
                { ...recorded, title: 'other', offsetWidth: 120 },
                recorded,
            );
            expect(keysOf(result)).toEqual(['offsetWidth']);
        });
    });
});
