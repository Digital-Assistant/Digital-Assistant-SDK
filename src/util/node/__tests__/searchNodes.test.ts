import { searchNodes } from '../searchNodes';
import * as CompareNodesModule from '../compareNodes';
import * as GetClickedInputLabelsModule from '../getClickedInputLabels';
import * as ProcessDistanceOfNodesModule from '../processDistanceOfNodes';
import * as GetObjDataModule from '../getObjData';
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
        expect(getClickedInputLabelsSpy).not.toHaveBeenCalled();
    });

    it('should keep expand-button candidates and fall back to distance when no label matches', async () => {
        const recordedNode = {
            node: { objectdata: '{}' },
            clickednodename: 'expected-label',
        };
        const element1 = document.createElement('button');
        const element2 = document.createElement('button');
        element2.classList.add('expand-button');
        const compareElements = [{ node: element1 }, { node: element2 }];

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
        getClickedInputLabelsSpy.mockReturnValue('other-label');

        const result = await searchNodes(recordedNode, compareElements);
        expect(result).toBe(element2);

        element2.classList.remove('expand-button');
        processDistanceOfNodesSpy.mockReturnValue(element1);
        const fallbackResult = await searchNodes(recordedNode, compareElements);
        expect(processDistanceOfNodesSpy).toHaveBeenCalledWith(
            [element1, element2],
            { nodeName: 'BUTTON' },
        );
        expect(fallbackResult).toBe(element1);
    });
});
