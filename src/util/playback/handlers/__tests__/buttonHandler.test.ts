import { handleButtonAction } from '../buttonHandler';
import { addToolTip } from '../../../notification';
import { translate } from '../../../translate';
import { invokeNextNode } from '../../invokeNextNode';

jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));
jest.mock('../../../translate', () => ({
    translate: jest.fn((key: string) => key),
}));
jest.mock('../../invokeNextNode', () => ({ invokeNextNode: jest.fn() }));

describe('handleButtonAction', () => {
    const selectedNode = { id: 'step-btn' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 3000;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should show clickable tooltip on parent for open calendar button', () => {
        const parent = document.createElement('div');
        const node = document.createElement('button');
        node.setAttribute('aria-label', 'Open Calendar');
        parent.appendChild(node);

        handleButtonAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            parent,
            selectedNode,
            navigationData,
            true,
            false,
        );
        expect(invokeNextNode).not.toHaveBeenCalled();
    });

    it('should highlight and advance for standard and btn-pill buttons', () => {
        const pillButton = document.createElement('button');
        pillButton.classList.add('btn-pill');
        const standardButton = document.createElement('button');

        for (const node of [pillButton, standardButton]) {
            jest.clearAllMocks();
            handleButtonAction({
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
        }
    });
});
