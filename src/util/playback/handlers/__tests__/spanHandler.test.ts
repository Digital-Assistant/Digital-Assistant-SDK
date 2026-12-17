import { handleSpanAction } from '../spanHandler';
import { addToolTip } from '../../../notification';
import { translate } from '../../../translate';
import { invokeNextNode } from '../../invokeNextNode';

jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));
jest.mock('../../../translate', () => ({
    translate: jest.fn((key: string) => key),
}));
jest.mock('../../invokeNextNode', () => ({ invokeNextNode: jest.fn() }));

describe('handleSpanAction', () => {
    const selectedNode = { id: 'step-span' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 1500;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should attach tooltip to grandparent for select2-selection spans', () => {
        const grandParent = document.createElement('div');
        const parent = document.createElement('div');
        const node = document.createElement('span');
        node.classList.add('select2-selection');
        grandParent.appendChild(parent);
        parent.appendChild(node);

        handleSpanAction({ node, selectedNode, navigationData, timeToInvoke });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            grandParent,
            selectedNode,
            navigationData,
            true,
            false,
        );
        expect(invokeNextNode).not.toHaveBeenCalled();
    });

    it('should attach animated tooltip to grandparent for radio replacement spans', () => {
        const grandParent = document.createElement('div');
        const parent = document.createElement('div');
        const node = document.createElement('span');
        node.classList.add('radio', 'replacement');
        grandParent.appendChild(parent);
        parent.appendChild(node);

        handleSpanAction({ node, selectedNode, navigationData, timeToInvoke });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            grandParent,
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
        expect(invokeNextNode).not.toHaveBeenCalled();
    });

    it('should highlight and advance for generic spans', () => {
        const node = document.createElement('span');

        handleSpanAction({ node, selectedNode, navigationData, timeToInvoke });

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
});
