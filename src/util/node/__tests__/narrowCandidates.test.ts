import {
    contradictsAllRecordedAttributes,
    narrowCandidates,
    recordedHasClass,
} from '../narrowCandidates';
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

    it('narrows identical siblings using v2 locator rowTextHash (unless isPersonal) and siblingIndex when total is unchanged', () => {
        document.body.innerHTML = `
            <table>
                <tbody>
                    <tr><td>Row A</td><td><button type="button">Edit</button></td></tr>
                    <tr><td>Row B</td><td><button type="button">Edit</button></td></tr>
                </tbody>
            </table>
        `;
        const buttons = Array.from(document.querySelectorAll('button'));
        getClickedInputLabelsSpy.mockReturnValue('Edit');

        const { computeRowTextHash } = jest.requireActual('../nodeLocator');
        const hashB = computeRowTextHash(buttons[1]);

        const byHash = narrowCandidates(
            buttons,
            { node: { clickednodename: 'Edit' } },
            {
                node: { nodeName: 'BUTTON' },
                locator: { context: { rowTextHash: hashB } },
            },
            false,
        );
        expect(byHash).toEqual([buttons[1]]);

        // When isPersonal is true, rowTextHash is ignored
        const skippedWhenPersonal = narrowCandidates(
            buttons,
            { node: { clickednodename: 'Edit' } },
            {
                node: { nodeName: 'BUTTON' },
                locator: { context: { rowTextHash: hashB } },
            },
            true,
        );
        expect(skippedWhenPersonal).toEqual(buttons);

        // siblingIndex narrows only when siblingTotal matches current page total
        const bySiblingIndex = narrowCandidates(
            buttons,
            { node: { clickednodename: 'Edit' } },
            {
                node: { nodeName: 'BUTTON' },
                locator: { context: { siblingIndex: 1, siblingTotal: 2 } },
            },
            false,
        );
        expect(bySiblingIndex).toEqual([buttons[1]]);

        // If siblingTotal changed (e.g. rows inserted), siblingIndex does not misfire
        const totalChanged = narrowCandidates(
            buttons,
            { node: { clickednodename: 'Edit' } },
            {
                node: { nodeName: 'BUTTON' },
                locator: { context: { siblingIndex: 0, siblingTotal: 5 } },
            },
            false,
        );
        expect(totalChanged).toEqual(buttons);
        document.body.innerHTML = '';
    });

    describe('contradictsAllRecordedAttributes', () => {
        it('returns true when candidate contradicts every recorded identifying attribute', () => {
            const wrongBtn = document.createElement('button');
            wrongBtn.id = 'cancel-btn';
            wrongBtn.setAttribute('name', 'cancel');
            wrongBtn.setAttribute('aria-label', 'Cancel');
            wrongBtn.title = 'Cancel';
            wrongBtn.textContent = 'Cancel';
            getClickedInputLabelsSpy.mockReturnValue('Cancel');

            const contradicted = contradictsAllRecordedAttributes(
                wrongBtn,
                { node: { clickednodename: 'Save' } },
                {
                    node: {
                        nodeName: 'BUTTON',
                        id: 'save-btn',
                        name: 'save',
                        ariaLabel: 'Save',
                        title: 'Save',
                        innerText: 'Save',
                        attributes: {
                            id: 'save-btn',
                            name: 'save',
                            'aria-label': 'Save',
                            title: 'Save',
                        },
                    },
                    meta: {},
                },
                false,
            );
            expect(contradicted).toBe(true);
        });

        it('returns false when at least one identifying attribute matches (dynamic ID or Step Editing rename)', () => {
            const renamedIdBtn = document.createElement('button');
            renamedIdBtn.id = 'dynamic-id-999';
            renamedIdBtn.textContent = 'Save';
            getClickedInputLabelsSpy.mockReturnValue('Save');

            expect(
                contradictsAllRecordedAttributes(
                    renamedIdBtn,
                    { node: { clickednodename: 'Save' } },
                    {
                        node: {
                            nodeName: 'BUTTON',
                            id: 'dynamic-id-1',
                            innerText: 'Save',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(false);

            // Legacy step renamed by author in Step Editing still matches recorded innerText
            expect(
                contradictsAllRecordedAttributes(
                    renamedIdBtn,
                    { node: { clickednodename: 'Click Save to submit order' } },
                    {
                        node: {
                            nodeName: 'BUTTON',
                            innerText: 'Save',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(false);
        });

        it('skips label contradiction for personal nodes while still checking non-personal attributes', () => {
            const dynamicUserBtn = document.createElement('button');
            dynamicUserBtn.textContent = 'Jane Smith';
            getClickedInputLabelsSpy.mockReturnValue('Jane Smith');

            // No other identifying attributes -> personal label change is allowed
            expect(
                contradictsAllRecordedAttributes(
                    dynamicUserBtn,
                    { node: { clickednodename: 'John Doe' } },
                    {
                        node: { nodeName: 'BUTTON', innerText: 'John Doe' },
                        meta: { isPersonal: true },
                    },
                    true,
                ),
            ).toBe(false);

            // Non-personal id contradicts -> rejected even when isPersonal is true
            dynamicUserBtn.id = 'profile-other';
            expect(
                contradictsAllRecordedAttributes(
                    dynamicUserBtn,
                    { node: { clickednodename: 'John Doe' } },
                    {
                        node: {
                            nodeName: 'BUTTON',
                            id: 'profile-owner',
                            innerText: 'John Doe',
                        },
                        meta: { isPersonal: true },
                    },
                    true,
                ),
            ).toBe(true);
        });

        it('treats matching .expand-button class as consistent when recorded element was .expand-button', () => {
            const toggleBtn = document.createElement('button');
            toggleBtn.classList.add('expand-button');
            toggleBtn.textContent = 'Collapse';
            getClickedInputLabelsSpy.mockReturnValue('Collapse');

            expect(
                contradictsAllRecordedAttributes(
                    toggleBtn,
                    { node: { clickednodename: 'Expand' } },
                    {
                        node: {
                            nodeName: 'BUTTON',
                            className: 'expand-button',
                            innerText: 'Expand',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(false);
        });

        it('checks href and returns false when zero identifying attributes were recorded', () => {
            const wrongLink = document.createElement('a');
            wrongLink.setAttribute('href', '#/items/2');
            wrongLink.textContent = 'Other';
            getClickedInputLabelsSpy.mockReturnValue('Other');

            expect(
                contradictsAllRecordedAttributes(
                    wrongLink,
                    { node: { clickednodename: 'Open' } },
                    {
                        node: {
                            nodeName: 'A',
                            href: 'http://localhost/#/items/1',
                            attributes: { href: '#/items/1' },
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(true);

            const bareDiv = document.createElement('div');
            expect(
                contradictsAllRecordedAttributes(
                    bareDiv,
                    { node: {} },
                    { node: { nodeName: 'DIV' }, meta: {} },
                    false,
                ),
            ).toBe(false);
            expect(contradictsAllRecordedAttributes(null, {}, {}, false)).toBe(
                true,
            );
        });

        it('falls back from empty real-browser innerText to textContent and matches recordedLabel against candidateInnerText', () => {
            const hiddenMultiChild = document.createElement('button');
            hiddenMultiChild.innerHTML = '<span>Save</span> <span>Order</span>';
            // Real browsers return "" for innerText on display:none elements
            Object.defineProperty(hiddenMultiChild, 'innerText', {
                configurable: true,
                get: () => '',
            });
            getClickedInputLabelsSpy.mockReturnValue('Save,Order');

            expect(
                contradictsAllRecordedAttributes(
                    hiddenMultiChild,
                    { node: { clickednodename: 'Save Order' } },
                    {
                        node: {
                            nodeName: 'BUTTON',
                            innerText: 'Save Order',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(false);
        });

        it('ignores generic tag-name fallback labels, Step Editing displayText, and volatile <select> innerText', () => {
            const icon = document.createElement('i');
            icon.className = 'fa-edit';
            getClickedInputLabelsSpy.mockReturnValue('i-fa-edit');
            expect(
                contradictsAllRecordedAttributes(
                    icon,
                    { node: { clickednodename: 'I' } },
                    { node: { nodeName: 'I' }, meta: {} },
                    false,
                ),
            ).toBe(false);

            // Legacy Step Editing rename sets meta.displayText === clickednodename without originalLabel
            const emailInput = document.createElement('input');
            emailInput.type = 'email';
            emailInput.placeholder = 'Enter email';
            getClickedInputLabelsSpy.mockReturnValue('Enter email');
            expect(
                contradictsAllRecordedAttributes(
                    emailInput,
                    { node: { clickednodename: 'Type customer email' } },
                    {
                        node: {
                            nodeName: 'INPUT',
                            placeholder: 'Enter email',
                            attributes: { placeholder: 'Enter email' },
                        },
                        meta: { displayText: 'Type customer email' },
                    },
                    false,
                ),
            ).toBe(false);

            // Dynamic <select> options change innerText without invalidating the element
            const select = document.createElement('select');
            select.innerHTML =
                '<option>US</option><option>CA</option><option>UK</option>';
            getClickedInputLabelsSpy.mockReturnValue('Country');
            expect(
                contradictsAllRecordedAttributes(
                    select,
                    { node: { clickednodename: 'Country' } },
                    {
                        node: {
                            nodeName: 'SELECT',
                            innerText: 'US\nCA',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(false);
        });

        it('checks placeholder, alt, and submit/button/reset value while ignoring sentinel hrefs (#, javascript:void(0))', () => {
            const wrongPlaceholder = document.createElement('input');
            wrongPlaceholder.type = 'text';
            wrongPlaceholder.placeholder = 'Phone';
            getClickedInputLabelsSpy.mockReturnValue('Phone');
            expect(
                contradictsAllRecordedAttributes(
                    wrongPlaceholder,
                    { node: { clickednodename: 'Email' } },
                    {
                        node: {
                            nodeName: 'INPUT',
                            placeholder: 'Email',
                            attributes: { placeholder: 'Email' },
                        },
                        meta: { isPersonal: true },
                    },
                    true,
                ),
            ).toBe(true);

            const wrongSubmit = document.createElement('input');
            wrongSubmit.type = 'submit';
            wrongSubmit.value = 'Reset';
            getClickedInputLabelsSpy.mockReturnValue('Reset');
            expect(
                contradictsAllRecordedAttributes(
                    wrongSubmit,
                    { node: { clickednodename: 'Apply' } },
                    {
                        node: {
                            nodeName: 'INPUT',
                            type: 'submit',
                            value: 'Apply',
                            attributes: { type: 'submit', value: 'Apply' },
                        },
                        meta: { isPersonal: true },
                    },
                    true,
                ),
            ).toBe(true);

            // Sentinel href="#" must NOT rescue a contradicting action link
            const wrongActionLink = document.createElement('a');
            wrongActionLink.setAttribute('href', '#');
            wrongActionLink.textContent = 'Cancel';
            getClickedInputLabelsSpy.mockReturnValue('Cancel');
            expect(
                contradictsAllRecordedAttributes(
                    wrongActionLink,
                    { node: { clickednodename: 'Save' } },
                    {
                        node: {
                            nodeName: 'A',
                            href: 'http://localhost/page#',
                            attributes: { href: '#' },
                            innerText: 'Save',
                        },
                        meta: {},
                    },
                    false,
                ),
            ).toBe(true);
        });
    });
});
