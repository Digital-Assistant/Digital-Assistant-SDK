import {
    handleCheckboxTagAction,
    handleOptionAction,
    handleSelectAction,
    handleTextareaAction,
} from '../formControlHandler';
import { CONFIG } from '../../../../config';
import { addToolTip } from '../../../notification';

jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));
jest.mock('../../../../config', () => ({
    CONFIG: {
        playNextAction: true,
    },
}));

describe('formControlHandler', () => {
    const selectedNode = { id: 'step-form' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 3000;

    beforeEach(() => {
        jest.clearAllMocks();
        CONFIG.playNextAction = true;
    });

    it('should pause playback and attach tooltip on parent for textarea', () => {
        const parent = document.createElement('div');
        const node = document.createElement('textarea');
        parent.appendChild(node);

        handleTextareaAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(CONFIG.playNextAction).toBe(false);
        expect(addToolTip).toHaveBeenCalledWith(
            node,
            parent,
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
    });

    it('should attach tooltip on select element', () => {
        const node = document.createElement('select');

        handleSelectAction({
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
            false,
            false,
            true,
        );
    });

    it('should attach tooltip on parent select for option element', () => {
        const select = document.createElement('select');
        const node = document.createElement('option');
        select.appendChild(node);

        handleOptionAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            select,
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
    });

    it('should attach tooltip on custom checkbox tag element', () => {
        const node = document.createElement('checkbox');

        handleCheckboxTagAction({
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
            false,
            false,
            true,
        );
    });
});
