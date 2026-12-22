import { searchNodes } from '../searchNodes';
import * as CompareNodesModule from '../compareNodes';
import * as GetClickedInputLabelsModule from '../getClickedInputLabels';
import * as ProcessDistanceOfNodesModule from '../processDistanceOfNodes';
import * as GetObjDataModule from '../getObjData';
import { UDAConsoleLogger } from '../../error/error-log';
import * as domJSON from 'domjson';

jest.mock('domjson', () => ({
    toJSON: jest.fn(),
}));

describe('searchNodes', () => {
    let compareNodesSpy: jest.SpyInstance;
    let getClickedInputLabelsSpy: jest.SpyInstance;
    let processDistanceOfNodesSpy: jest.SpyInstance;
    let getObjDataSpy: jest.SpyInstance;
    let domToJSONSpy: jest.SpyInstance;

    beforeEach(() => {
        compareNodesSpy = jest.spyOn(CompareNodesModule, 'compareNodes');
        getClickedInputLabelsSpy = jest.spyOn(
            GetClickedInputLabelsModule,
            'getClickedInputLabels',
        );
        processDistanceOfNodesSpy = jest.spyOn(
            ProcessDistanceOfNodesModule,
            'processDistanceOfNodes',
        );
        getObjDataSpy = jest.spyOn(GetObjDataModule, 'getObjData');
        domToJSONSpy = jest.spyOn(domJSON, 'toJSON');
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should return a single matched node', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'label',
        };
        const element = document.createElement('div');
        element.textContent = 'label';
        const compareElements = [{ node: element }];

        getObjDataSpy.mockReturnValue({ node: { nodeName: 'DIV' }, meta: {} });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'DIV' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(element);
    });

    it('should return null if no nodes match', async () => {
        const recordedNode = { node: { objectdata: '{}' } };
        const compareElements = [{ node: document.createElement('div') }];

        getObjDataSpy.mockReturnValue({ node: { nodeName: 'DIV' }, meta: {} });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'DIV' } });
        compareNodesSpy.mockReturnValue({
            matched: 0,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBeNull();
    });

    it('should handle multiple matching nodes and resolve with labels', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'label1',
        };
        const element1 = document.createElement('div');
        const element2 = document.createElement('div');
        const compareElements = [{ node: element1 }, { node: element2 }];

        getObjDataSpy.mockReturnValue({ node: { nodeName: 'DIV' }, meta: {} });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'DIV' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === element1 ? 'label1' : 'label2',
        );

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(element1);
    });

    it('should handle multiple matching nodes and resolve with distance', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'label',
        };
        const element1 = document.createElement('div');
        const element2 = document.createElement('div');
        const compareElements = [{ node: element1 }, { node: element2 }];

        getObjDataSpy.mockReturnValue({ node: { nodeName: 'DIV' }, meta: {} });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'DIV' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockReturnValue('label');
        processDistanceOfNodesSpy.mockReturnValue(element2);

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(element2);
    });

    it('should pass isPersonalNode flag and match via innerTextFlag tolerance', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'label',
        };
        const element = document.createElement('div');
        const compareElements = [{ node: element }];

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'DIV' },
            meta: { isPersonal: true },
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'DIV' } });
        compareNodesSpy.mockReturnValue({
            matched: 4,
            count: 2,
            innerTextFlag: true,
            innerChildNodes: 1,
        });

        const result = await searchNodes(recordedNode, compareElements);
        expect(compareNodesSpy).toHaveBeenCalledWith(
            { nodeName: 'DIV' },
            { nodeName: 'DIV' },
            true,
        );
        expect(result).toBe(element);
    });

    it('should match CKEDITOR node with +1 score tolerance and deduplicate repeated DOM nodes', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'editor',
        };
        const editor = document.createElement('ckeditor');
        editor.textContent = 'editor';
        const compareElements = [{ node: editor }, { node: editor }];

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'CKEDITOR' },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'CKEDITOR' } });
        compareNodesSpy.mockReturnValue({
            matched: 4,
            count: 5,
            innerTextFlag: false,
            innerChildNodes: 0,
        });

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(editor);
        expect(processDistanceOfNodesSpy).not.toHaveBeenCalled();
    });

    it('should keep expand-button candidates only when recorded node had expand-button and fall back to distance otherwise', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'expected-label',
        };
        const element1 = document.createElement('button');
        const element2 = document.createElement('button');
        element2.classList.add('expand-button');
        const compareElements = [{ node: element1 }, { node: element2 }];

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'BUTTON', className: 'expand-button' },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockReturnValue('other-label');

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(element2);

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'BUTTON' },
            meta: { isPersonal: true },
        });
        processDistanceOfNodesSpy.mockReturnValue(element1);
        const fallbackResult = await searchNodes(recordedNode, compareElements);
        expect(processDistanceOfNodesSpy).toHaveBeenCalledWith(
            [element1, element2],
            { nodeName: 'BUTTON' },
        );
        expect(fallbackResult).toBe(element1);
    });

    it('reads recordedNode.node.clickednodename case-insensitively with trimmed/collapsed whitespace', async () => {
        const element1 = document.createElement('button');
        const element2 = document.createElement('button');
        const recordedNode = {
            index: 0,
            node: {
                objectdata: '{}',
                clickednodename: '  Save   Changes  ',
            },
        };

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'BUTTON' },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === element1 ? 'save changes' : 'Cancel',
        );

        const result = await searchNodes(recordedNode, [
            { node: element2 },
            { node: element1 },
        ]);
        expect(result).toBe(element1);
        expect(processDistanceOfNodesSpy).not.toHaveBeenCalled();
    });

    it('does not hijack to .expand-button when recorded node was not .expand-button, but allows it when it was', async () => {
        const saveBtn = document.createElement('button');
        const expandBtn = document.createElement('button');
        expandBtn.classList.add('expand-button');

        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'BUTTON', className: 'btn-primary' },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === saveBtn ? 'Save' : 'Cancel',
        );

        const notExpandResult = await searchNodes(
            {
                index: 0,
                node: { objectdata: '{}', clickednodename: 'Save' },
            },
            [{ node: expandBtn }, { node: saveBtn }],
        );
        expect(notExpandResult).toBe(saveBtn);

        // Even when multiple candidates match label (or personal text varies), a non-expand recording
        // must fall back to distance rather than hijacking to .expand-button.
        const otherBtn = document.createElement('button');
        getClickedInputLabelsSpy.mockReturnValue('Save');
        processDistanceOfNodesSpy.mockReturnValue(otherBtn);
        const fallbackResult = await searchNodes(
            {
                index: 0,
                node: { objectdata: '{}', clickednodename: 'Save' },
            },
            [{ node: expandBtn }, { node: otherBtn }],
        );
        expect(fallbackResult).toBe(otherBtn);

        // When the recorded node itself was an .expand-button, keeping .expand-button candidates is allowed.
        getObjDataSpy.mockReturnValue({
            node: { nodeName: 'BUTTON', className: 'btn expand-button' },
            meta: {},
        });
        const actualExpandResult = await searchNodes(
            {
                index: 0,
                node: { objectdata: '{}', clickednodename: 'Expand' },
            },
            [{ node: otherBtn }, { node: expandBtn }],
        );
        expect(actualExpandResult).toBe(expandBtn);
    });

    it('narrows ambiguous candidates successively by href, name, aria-label/title, and id', async () => {
        domToJSONSpy.mockImplementation((el: HTMLElement) => ({
            node: { nodeName: el.nodeName },
        }));
        compareNodesSpy.mockReturnValue({
            matched: 1,
            count: 1,
            innerTextFlag: false,
            innerChildNodes: 0,
        });
        getClickedInputLabelsSpy.mockReturnValue('Edit');

        // 1. Narrow by href
        const link1 = document.createElement('a');
        link1.setAttribute('href', '/items/1');
        const link2 = document.createElement('a');
        link2.setAttribute('href', '/items/2');
        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'A',
                href: 'http://localhost/items/2',
                attributes: { href: 'http://localhost/items/2' },
            },
            meta: {},
        });
        const hrefMatch = await searchNodes(
            { index: 0, node: { objectdata: '{}', clickednodename: 'Edit' } },
            [{ node: link1 }, { node: link2 }],
        );
        expect(hrefMatch).toBe(link2);

        // 2. Narrow by name
        const btnByName1 = document.createElement('button');
        btnByName1.setAttribute('name', 'edit-first');
        const btnByName2 = document.createElement('button');
        btnByName2.setAttribute('name', 'edit-second');
        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'BUTTON',
                name: 'edit-second',
                attributes: { name: 'edit-second' },
            },
            meta: {},
        });
        const nameMatch = await searchNodes(
            { index: 0, node: { objectdata: '{}', clickednodename: 'Edit' } },
            [{ node: btnByName1 }, { node: btnByName2 }],
        );
        expect(nameMatch).toBe(btnByName2);

        // 3. Narrow by aria-label / title
        const btnByLabel1 = document.createElement('button');
        btnByLabel1.setAttribute('aria-label', 'Edit Row 1');
        btnByLabel1.setAttribute('title', 'Edit Row 1');
        const btnByLabel2 = document.createElement('button');
        btnByLabel2.setAttribute('aria-label', 'Edit Row 2');
        btnByLabel2.setAttribute('title', 'Edit Row 2');
        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'BUTTON',
                title: 'Edit Row 2',
                attributes: {
                    'aria-label': 'Edit Row 2',
                    title: 'Edit Row 2',
                },
            },
            meta: {},
        });
        const labelMatch = await searchNodes(
            { index: 0, node: { objectdata: '{}', clickednodename: 'Edit' } },
            [{ node: btnByLabel1 }, { node: btnByLabel2 }],
        );
        expect(labelMatch).toBe(btnByLabel2);

        // 4. Narrow by id
        const btnById1 = document.createElement('button');
        btnById1.id = 'edit-btn-1';
        const btnById2 = document.createElement('button');
        btnById2.id = 'edit-btn-2';
        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'BUTTON',
                id: 'edit-btn-2',
                attributes: { id: 'edit-btn-2' },
            },
            meta: {},
        });
        const idMatch = await searchNodes(
            { index: 0, node: { objectdata: '{}', clickednodename: 'Edit' } },
            [{ node: btnById1 }, { node: btnById2 }],
        );
        expect(idMatch).toBe(btnById2);
    });

    it('excludes UDA UI, .uda_exclude, [udaIgnoreClick], and [inert] candidates before comparison', async () => {
        const udaRoot = document.createElement('div');
        udaRoot.id = 'udan-react-root';
        const udaBtn = document.createElement('button');
        udaBtn.textContent = 'Save';
        udaRoot.appendChild(udaBtn);

        const inertWrap = document.createElement('div');
        inertWrap.setAttribute('inert', '');
        const inertBtn = document.createElement('button');
        inertBtn.textContent = 'Save';
        inertWrap.appendChild(inertBtn);

        const validBtn = document.createElement('button');
        validBtn.textContent = 'Save';
        document.body.append(udaRoot, inertWrap, validBtn);

        try {
            domToJSONSpy.mockClear();
            getObjDataSpy.mockReturnValue({
                node: { nodeName: 'BUTTON', innerText: 'Save' },
                meta: {},
            });
            domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
            compareNodesSpy.mockReturnValue({
                matched: 1,
                count: 1,
                innerTextFlag: false,
                innerChildNodes: 0,
            });
            getClickedInputLabelsSpy.mockReturnValue('Save');

            const result = await searchNodes(
                {
                    index: 0,
                    node: { objectdata: '{}', clickednodename: 'Save' },
                },
                [{ node: udaBtn }, { node: inertBtn }, { node: validBtn }],
            );

            expect(result).toBe(validBtn);
            expect(domToJSONSpy).toHaveBeenCalledTimes(1);
            expect(domToJSONSpy).toHaveBeenCalledWith(validBtn, {
                serialProperties: true,
            });
        } finally {
            udaRoot.remove();
            inertWrap.remove();
            validBtn.remove();
        }
    });

    it('prefers rendered candidates over hidden duplicates and falls back to hidden-only candidates', async () => {
        const hiddenBtn = document.createElement('button');
        hiddenBtn.textContent = 'Save';
        hiddenBtn.style.display = 'none';

        const visibleBtn = document.createElement('button');
        visibleBtn.textContent = 'Save';

        Object.defineProperty(hiddenBtn, 'getClientRects', {
            configurable: true,
            value: () => [],
        });
        Object.defineProperty(visibleBtn, 'getClientRects', {
            configurable: true,
            value: () => [{ width: 80, height: 30 }],
        });

        document.body.append(hiddenBtn, visibleBtn);
        try {
            domToJSONSpy.mockClear();
            getObjDataSpy.mockReturnValue({
                node: { nodeName: 'BUTTON', innerText: 'Save' },
                meta: {},
            });
            domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
            compareNodesSpy.mockReturnValue({
                matched: 1,
                count: 1,
                innerTextFlag: false,
                innerChildNodes: 0,
            });
            getClickedInputLabelsSpy.mockReturnValue('Save');

            const renderedWin = await searchNodes(
                {
                    index: 0,
                    node: { objectdata: '{}', clickednodename: 'Save' },
                },
                [{ node: hiddenBtn }, { node: visibleBtn }],
            );
            expect(renderedWin).toBe(visibleBtn);
            expect(processDistanceOfNodesSpy).not.toHaveBeenCalled();

            // Hidden-only fallback preserves styled hidden inputs/checkboxes
            const hiddenOnly = await searchNodes(
                {
                    index: 0,
                    node: { objectdata: '{}', clickednodename: 'Save' },
                },
                [{ node: hiddenBtn }],
            );
            expect(hiddenOnly).toBe(hiddenBtn);
        } finally {
            hiddenBtn.remove();
            visibleBtn.remove();
        }
    });

    it('rejects a contradicting sole candidate with null and logs refusal counts without page text', async () => {
        const loggerSpy = jest
            .spyOn(UDAConsoleLogger, 'info')
            .mockImplementation(() => {});

        const wrongSibling = document.createElement('button');
        wrongSibling.id = 'secret-cancel-id';
        wrongSibling.textContent = 'Sensitive Page Text';

        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'BUTTON',
                id: 'save-btn',
                innerText: 'Save Secret',
                attributes: { id: 'save-btn' },
            },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
        compareNodesSpy.mockReturnValue({
            matched: 5,
            count: 5,
            innerTextFlag: true,
            innerChildNodes: 1,
        });
        getClickedInputLabelsSpy.mockReturnValue('Sensitive Page Text');

        const result = await searchNodes(
            {
                index: 0,
                node: { objectdata: '{}', clickednodename: 'Save Secret' },
            },
            [{ node: wrongSibling }],
        );

        expect(result).toBeNull();
        expect(loggerSpy).toHaveBeenCalledTimes(1);
        const loggedMessage = String(loggerSpy.mock.calls[0][0]);
        expect(loggedMessage).toContain('filter=sole-candidate-contradiction');
        expect(loggedMessage).toContain('eligible=1');
        expect(loggedMessage).toContain('matched=1');
        expect(loggedMessage).not.toContain('Sensitive Page Text');
        expect(loggedMessage).not.toContain('Save Secret');
        expect(loggedMessage).not.toContain('secret-cancel-id');
    });

    it('rejects multiple contradicting siblings with all-candidates-contradiction and logs excluded-elements when all candidates are excluded', async () => {
        const loggerSpy = jest
            .spyOn(UDAConsoleLogger, 'info')
            .mockImplementation(() => {});

        const cancelBtn = document.createElement('button');
        cancelBtn.id = 'cancel-btn';
        cancelBtn.textContent = 'Cancel';
        const deleteBtn = document.createElement('button');
        deleteBtn.id = 'delete-btn';
        deleteBtn.textContent = 'Delete';

        getObjDataSpy.mockReturnValue({
            node: {
                nodeName: 'BUTTON',
                id: 'save-btn',
                innerText: 'Save',
                attributes: { id: 'save-btn' },
            },
            meta: {},
        });
        domToJSONSpy.mockReturnValue({ node: { nodeName: 'BUTTON' } });
        compareNodesSpy.mockReturnValue({
            matched: 5,
            count: 5,
            innerTextFlag: true,
            innerChildNodes: 1,
        });
        getClickedInputLabelsSpy.mockImplementation((node) =>
            node === cancelBtn ? 'Cancel' : 'Delete',
        );

        const multiResult = await searchNodes(
            {
                index: 0,
                node: { objectdata: '{}', clickednodename: 'Save' },
            },
            [{ node: cancelBtn }, { node: deleteBtn }],
        );
        expect(multiResult).toBeNull();
        expect(processDistanceOfNodesSpy).not.toHaveBeenCalled();
        expect(String(loggerSpy.mock.calls[0][0])).toContain(
            'filter=all-candidates-contradiction',
        );

        loggerSpy.mockClear();
        const excludedWrap = document.createElement('div');
        excludedWrap.className = 'uda_exclude';
        const excludedBtn = document.createElement('button');
        excludedWrap.appendChild(excludedBtn);
        document.body.appendChild(excludedWrap);
        try {
            const excludedResult = await searchNodes(
                { index: 0, node: { objectdata: '{}' } },
                [{ node: excludedBtn }],
            );
            expect(excludedResult).toBeNull();
            expect(String(loggerSpy.mock.calls[0][0])).toContain(
                'filter=excluded-elements',
            );
        } finally {
            excludedWrap.remove();
        }
    });
});
