import { handleCkeditorAction, handleNgSelectAction } from '../widgetHandler';
import { addToolTip } from '../../../notification';

jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));

describe('widgetHandler', () => {
    const selectedNode = { id: 'step-widget' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 3000;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should attach clickable tooltip for ckeditor element', () => {
        const node = document.createElement('ckeditor');

        handleCkeditorAction({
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
    });

    it('should attach tooltip for ng-select element', () => {
        const node = document.createElement('ng-select');

        handleNgSelectAction({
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
        );
    });
});
