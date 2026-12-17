import { handleDefaultAction } from '../defaultHandler';
import { inArray } from '../../../inArray';
import { addToolTip } from '../../../notification';
import { translate } from '../../../translate';
import { invokeNextNode } from '../../invokeNextNode';

jest.mock('../../../inArray', () => ({ inArray: jest.fn() }));
jest.mock('../../../node', () => ({
    nodeConfig: {
        specialInputClickClassNames: ['mat-select-trigger'],
    },
}));
jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));
jest.mock('../../../translate', () => ({
    translate: jest.fn((key: string) => key),
}));
jest.mock('../../invokeNextNode', () => ({ invokeNextNode: jest.fn() }));

describe('handleDefaultAction', () => {
    const selectedNode = { id: 'step-default' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 2500;

    beforeEach(() => {
        jest.clearAllMocks();
        (inArray as jest.Mock).mockImplementation(
            (val: string, arr: string[]) => arr.includes(val),
        );
    });

    it('should show clickable tooltip and invoke next node for special input class names', () => {
        const node = document.createElement('div');
        node.classList.add('mat-select-trigger');

        handleDefaultAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            node,
            selectedNode,
            navigationData,
            true,
            false,
        );
        expect(invokeNextNode).toHaveBeenCalledWith(node, timeToInvoke);
    });

    it('should highlight and invoke next node for standard elements', () => {
        const node = document.createElement('a');
        node.classList.add('nav-link');

        handleDefaultAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(translate).toHaveBeenCalledWith('highLightText');
        expect(addToolTip).toHaveBeenCalledWith(
            node,
            node,
            selectedNode,
            navigationData,
            false,
            false,
            false,
            'highLightText',
            false,
            true,
        );
        expect(invokeNextNode).toHaveBeenCalledWith(node, timeToInvoke);
    });

    it('should handle nodes without classList', () => {
        const node = { nodeName: 'CUSTOM' } as unknown as HTMLElement;

        handleDefaultAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalled();
        expect(invokeNextNode).toHaveBeenCalledWith(node, timeToInvoke);
    });
});
