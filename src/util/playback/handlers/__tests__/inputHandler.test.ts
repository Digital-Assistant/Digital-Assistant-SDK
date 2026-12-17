import { handleInputAction } from '../inputHandler';
import { addToolTip } from '../../../notification';
import { translate } from '../../../translate';
import { invokeNextNode } from '../../invokeNextNode';

jest.mock('../../../notification', () => ({ addToolTip: jest.fn() }));
jest.mock('../../../translate', () => ({
    translate: jest.fn((key: string) => key),
}));
jest.mock('../../invokeNextNode', () => ({ invokeNextNode: jest.fn() }));

const nestInParents = (node: HTMLElement, depth: number): HTMLElement[] => {
    const parents: HTMLElement[] = [];
    let current: HTMLElement = node;
    for (let i = 0; i < depth; i++) {
        const parent = document.createElement('div');
        parent.appendChild(current);
        parents.push(parent);
        current = parent;
    }
    return parents;
};

describe('handleInputAction', () => {
    const selectedNode = { id: 'step-1' };
    const navigationData = { id: 'rec-1' };
    const timeToInvoke = 2000;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each(['select2-search__field', 'mat-autocomplete-trigger'])(
        'should attach tooltip 5 ancestors up for %s inputs',
        (className) => {
            const node = document.createElement('input');
            node.classList.add(className);
            const parents = nestInParents(node, 5);

            handleInputAction({
                node,
                selectedNode,
                navigationData,
                timeToInvoke,
            });

            expect(addToolTip).toHaveBeenCalledWith(
                node,
                parents[4],
                selectedNode,
                navigationData,
                false,
                true,
            );
            expect(invokeNextNode).not.toHaveBeenCalled();
        },
    );

    it('should attach tooltip 4 ancestors up for combobox inputs', () => {
        const node = document.createElement('input');
        node.setAttribute('role', 'combobox');
        const parents = nestInParents(node, 4);

        handleInputAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            parents[3],
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
    });

    it.each([
        ['checkbox', 'mat-checkbox-input'],
        ['radio', 'mat-radio-input'],
    ])(
        'should attach tooltip 2 ancestors up for Material %s (%s)',
        (type, className) => {
            const node = document.createElement('input');
            node.setAttribute('type', type);
            node.classList.add(className);
            const parents = nestInParents(node, 2);

            handleInputAction({
                node,
                selectedNode,
                navigationData,
                timeToInvoke,
            });

            expect(addToolTip).toHaveBeenCalledWith(
                node,
                parents[1],
                selectedNode,
                navigationData,
                false,
                false,
                true,
            );
        },
    );

    it('should highlight and advance for submit inputs', () => {
        const node = document.createElement('input');
        node.setAttribute('type', 'submit');

        handleInputAction({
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

    it('should handle text input with ngxdaterangepickermd attribute', () => {
        const node = document.createElement('input');
        node.setAttribute('type', 'text');
        node.setAttribute('ngxdaterangepickermd', '');
        const [parent] = nestInParents(node, 1);

        handleInputAction({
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
            false,
            false,
            false,
        );
    });

    it('should handle text input with uib-datepicker-popup attribute', () => {
        const node = document.createElement('input');
        node.setAttribute('type', 'text');
        node.setAttribute('uib-datepicker-popup', '');
        const parents = nestInParents(node, 2);

        handleInputAction({
            node,
            selectedNode,
            navigationData,
            timeToInvoke,
        });

        expect(addToolTip).toHaveBeenCalledWith(
            node,
            parents[1],
            selectedNode,
            navigationData,
            true,
            false,
        );
    });

    it('should handle plain text input', () => {
        const node = document.createElement('input');
        node.setAttribute('type', 'text');

        handleInputAction({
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
            true,
            true,
        );
    });

    it('should handle date input', () => {
        const node = document.createElement('input');
        node.setAttribute('type', 'date');

        handleInputAction({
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
            false,
        );
    });

    it.each(['checkbox', 'radio', 'email', null])(
        'should attach tooltip to parentNode for %s input',
        (type) => {
            const node = document.createElement('input');
            if (type) {
                node.setAttribute('type', type);
            }
            const [parent] = nestInParents(node, 1);

            handleInputAction({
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
                false,
                false,
                true,
            );
        },
    );
});
