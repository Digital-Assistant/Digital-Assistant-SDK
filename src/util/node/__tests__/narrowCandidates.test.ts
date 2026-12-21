import { narrowCandidates, recordedHasClass } from '../narrowCandidates';
import * as GetClickedInputLabelsModule from '../getClickedInputLabels';
import type { RecordedObjectData } from '../../../models/RecordedObjectData';

describe('narrowCandidates', () => {
    let getClickedInputLabelsSpy: jest.SpyInstance;

    beforeEach(() => {
        getClickedInputLabelsSpy = jest.spyOn(
            GetClickedInputLabelsModule,
            'getClickedInputLabels',
        );
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('recordedHasClass', () => {
        it('detects class tokens in className or attributes.class without substring false positives', () => {
            expect(recordedHasClass(undefined, 'expand-button')).toBe(false);
            expect(
                recordedHasClass(
                    { className: 'btn expand-button-wrapper' },
                    'expand-button',
                ),
            ).toBe(false);
            expect(
                recordedHasClass(
                    { className: 'btn expand-button primary' },
                    'expand-button',
                ),
            ).toBe(true);
            expect(
                recordedHasClass(
                    { attributes: { class: '  icon   expand-button ' } },
                    'expand-button',
                ),
            ).toBe(true);
        });
    });

    it('returns early when candidates has 0 or 1 element', () => {
        const single = document.createElement('button');
        expect(narrowCandidates([], {}, {})).toEqual([]);
        expect(narrowCandidates([single], {}, {})).toEqual([single]);
        expect(getClickedInputLabelsSpy).not.toHaveBeenCalled();
    });

    it('resolves label in priority order meta.originalLabel > node.clickednodename > clickednodename with whitespace/case normalization', () => {
        const btn1 = document.createElement('button');
        const btn2 = document.createElement('button');
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === btn2 ? '  Save   Draft  ' : 'Discard',
        );

        const recordedData: RecordedObjectData = {
            node: { nodeName: 'BUTTON' },
            meta: { originalLabel: 'save draft' },
        };
        const resultFromMeta = narrowCandidates(
            [btn1, btn2],
            {
                clickednodename: 'Discard',
                node: { clickednodename: 'Discard' },
            },
            recordedData,
        );
        expect(resultFromMeta).toEqual([btn2]);

        const resultFromInnerNode = narrowCandidates(
            [btn1, btn2],
            {
                clickednodename: 'Discard',
                node: { clickednodename: '  SAVE   DRAFT ' },
            },
            { node: { nodeName: 'BUTTON' }, meta: {} },
        );
        expect(resultFromInnerNode).toEqual([btn2]);

        const resultFromOuterNode = narrowCandidates(
            [btn1, btn2],
            { clickednodename: 'save draft' },
            { node: { nodeName: 'BUTTON' }, meta: {} },
        );
        expect(resultFromOuterNode).toEqual([btn2]);
    });

    it('guards .expand-button fallback so unrelated .expand-button never hijacks non-expand recordings', () => {
        const expandBtn = document.createElement('button');
        expandBtn.classList.add('expand-button');
        const otherBtn = document.createElement('button');
        getClickedInputLabelsSpy.mockReturnValue('Unrelated');

        const nonExpandResult = narrowCandidates(
            [expandBtn, otherBtn],
            { clickednodename: 'Save' },
            {
                node: { nodeName: 'BUTTON', className: 'btn-primary' },
                meta: {},
            },
        );
        expect(nonExpandResult).toEqual([expandBtn, otherBtn]);

        const expandFromAttrResult = narrowCandidates(
            [otherBtn, expandBtn],
            { clickednodename: 'Toggle' },
            {
                node: {
                    nodeName: 'BUTTON',
                    attributes: { class: 'tree-toggle expand-button' },
                },
                meta: {},
            },
        );
        expect(expandFromAttrResult).toEqual([expandBtn]);
    });

    it('prefers exact label match over .expand-button fallback when multiple .expand-button candidates have distinct labels', () => {
        const expandRow1 = document.createElement('button');
        expandRow1.classList.add('expand-button');
        const expandRow2 = document.createElement('button');
        expandRow2.classList.add('expand-button');

        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === expandRow1 ? 'Expand Order 1' : 'Expand Order 2',
        );

        const result = narrowCandidates(
            [expandRow1, expandRow2],
            { clickednodename: 'Expand Order 2' },
            {
                node: {
                    nodeName: 'BUTTON',
                    className: 'btn expand-button',
                },
                meta: {},
            },
        );
        expect(result).toEqual([expandRow2]);
    });

    it('falls back past whitespace-only meta.originalLabel and empty attributes[aria-label]', () => {
        const btn1 = document.createElement('button');
        btn1.setAttribute('aria-label', 'First action');
        const btn2 = document.createElement('button');
        btn2.setAttribute('aria-label', 'Second action');
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === btn2 ? 'Submit' : 'Cancel',
        );

        const labelFallbackResult = narrowCandidates(
            [btn1, btn2],
            { node: { clickednodename: 'Submit' } },
            {
                node: { nodeName: 'BUTTON' },
                meta: { originalLabel: '   ' },
            },
        );
        expect(labelFallbackResult).toEqual([btn2]);

        getClickedInputLabelsSpy.mockReturnValue('Same Label');
        const ariaFallbackResult = narrowCandidates(
            [btn1, btn2],
            { clickednodename: 'Same Label' },
            {
                node: {
                    nodeName: 'BUTTON',
                    attributes: { 'aria-label': '' },
                    ariaLabel: 'Second action',
                },
                meta: {},
            },
        );
        expect(ariaFallbackResult).toEqual([btn2]);
    });

    it('applies non-emptying filters in order: label -> href -> name -> aria-label -> title -> id and stops early at 1', () => {
        const a1 = document.createElement('a');
        a1.setAttribute('href', '/orders/1');
        const a2 = document.createElement('a');
        a2.setAttribute('href', '/orders/2');
        getClickedInputLabelsSpy.mockReturnValue('Open');

        // Label matches both, href narrows to a2 (matching resolved HTMLAnchorElement.href)
        const hrefResult = narrowCandidates(
            [a1, a2],
            { clickednodename: 'Open' },
            {
                node: {
                    nodeName: 'A',
                    href: 'http://localhost/orders/2',
                    attributes: { href: 'http://localhost/orders/2' },
                },
            },
        );
        expect(hrefResult).toEqual([a2]);

        // Non-emptying: if href matches none, preserves candidates and continues to name -> aria-label -> title -> id
        const b1 = document.createElement('button');
        b1.setAttribute('name', 'action');
        b1.setAttribute('aria-label', 'Row 1 Action');
        b1.setAttribute('title', 'First');
        b1.id = 'btn-1';

        const b2 = document.createElement('button');
        b2.setAttribute('name', 'action');
        b2.setAttribute('aria-label', 'Row 2 Action');
        b2.setAttribute('title', 'Second');
        b2.id = 'btn-2';

        const b3 = document.createElement('button');
        b3.setAttribute('name', 'action');
        b3.setAttribute('aria-label', 'Row 2 Action');
        b3.setAttribute('title', 'Third');
        b3.id = 'btn-3';

        const titleResult = narrowCandidates(
            [b1, b2, b3],
            { clickednodename: 'Open' },
            {
                node: {
                    nodeName: 'BUTTON',
                    attributes: {
                        href: '/missing',
                        name: 'action',
                        'aria-label': '  row 2 action ',
                        title: '  THIRD  ',
                        id: 'btn-1',
                    },
                },
            },
        );
        // Stopped early at title (1 candidate left), so id='btn-1' did not override
        expect(titleResult).toEqual([b3]);
    });

    it('falls through aria-label and title to id when still ambiguous', () => {
        const b1 = document.createElement('button');
        b1.setAttribute('aria-label', 'Edit');
        b1.setAttribute('title', 'Edit item');
        b1.id = 'edit-1';

        const b2 = document.createElement('button');
        b2.setAttribute('aria-label', 'Edit');
        b2.setAttribute('title', 'Edit item');
        b2.id = 'edit-2';

        getClickedInputLabelsSpy.mockReturnValue('Edit');

        const idResult = narrowCandidates(
            [b1, b2],
            { clickednodename: 'Edit' },
            {
                node: {
                    nodeName: 'BUTTON',
                    ariaLabel: 'edit',
                    title: 'edit item',
                    id: 'edit-2',
                },
            },
        );
        expect(idResult).toEqual([b2]);
    });

    it('narrows hash links when domJSON absolutizes attributes.href differently from resolved node.href', () => {
        const link1 = document.createElement('a');
        link1.setAttribute('href', '#/items/1/edit');
        const link2 = document.createElement('a');
        link2.setAttribute('href', '#/items/2/edit');
        getClickedInputLabelsSpy.mockReturnValue('Edit');

        // domJSON turns raw attribute "#/items/2/edit" into "<origin>/#/items/2/edit"
        // while the browser's resolved HTMLAnchorElement.href includes the current pathname.
        const resultFromResolvedProp = narrowCandidates(
            [link1, link2],
            { clickednodename: 'Edit' },
            {
                node: {
                    nodeName: 'A',
                    href: link2.href,
                    attributes: { href: 'http://localhost/#/items/2/edit' },
                },
            },
        );
        expect(resultFromResolvedProp).toEqual([link2]);

        // Cross-origin / mangled attributes.href-only fallback matches relative path/query/hash.
        const resultFromCrossOrigin = narrowCandidates(
            [link1, link2],
            { clickednodename: 'Edit' },
            {
                node: {
                    nodeName: 'A',
                    href: 'https://qa.example.com/index.html#/items/2/edit',
                    attributes: {
                        href: 'https://qa.example.com/#/items/2/edit',
                    },
                },
            },
        );
        expect(resultFromCrossOrigin).toEqual([link2]);
    });

    it('does not narrow to zero candidates when no filter matches any candidate', () => {
        const b1 = document.createElement('button');
        const b2 = document.createElement('button');
        getClickedInputLabelsSpy.mockReturnValue('Different');

        const result = narrowCandidates(
            [b1, b2],
            { clickednodename: 'Missing' },
            {
                node: {
                    nodeName: 'BUTTON',
                    attributes: {
                        href: '/none',
                        name: 'none',
                        'aria-label': 'none',
                        title: 'none',
                        id: 'none',
                    },
                },
            },
        );
        expect(result).toEqual([b1, b2]);
    });
});
