import { addToolTip } from '../../notification';
import { translate } from '../../translate';
import { invokeNextNode } from '../invokeNextNode';
import { getAncestor, PlaybackActionContext } from './types';

const isAutocompleteInput = (node: HTMLElement): boolean =>
    Boolean(
        node.classList &&
        (node.classList.contains('select2-search__field') ||
            node.classList.contains('mat-autocomplete-trigger')),
    );

const isMaterialToggleInput = (node: HTMLElement): boolean => {
    const type = node.getAttribute('type');
    return Boolean(
        (type === 'checkbox' || type === 'radio') &&
        node.classList &&
        (node.classList.contains('mat-checkbox-input') ||
            node.classList.contains('mat-radio-input')),
    );
};

const handleSpecialInput = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): boolean => {
    if (isAutocompleteInput(node)) {
        addToolTip(
            node,
            getAncestor(node, 5),
            selectedNode,
            navigationData,
            false,
            true,
        );
        return true;
    }

    if (node.getAttribute('role') === 'combobox') {
        addToolTip(
            node,
            getAncestor(node, 4),
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
        return true;
    }

    if (isMaterialToggleInput(node)) {
        addToolTip(
            node,
            getAncestor(node, 2),
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
        return true;
    }

    return false;
};

const handleTextInput = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    if (node.hasAttribute('ngxdaterangepickermd')) {
        addToolTip(
            node,
            node.parentNode,
            selectedNode,
            navigationData,
            false,
            false,
            false,
        );
        return;
    }

    if (node.hasAttribute('uib-datepicker-popup')) {
        addToolTip(
            node,
            getAncestor(node, 2),
            selectedNode,
            navigationData,
            true,
            false,
        );
        return;
    }

    addToolTip(node, node, selectedNode, navigationData, false, true, true);
};

export const handleInputAction = (context: PlaybackActionContext): void => {
    if (handleSpecialInput(context)) {
        return;
    }

    const { node, selectedNode, navigationData, timeToInvoke } = context;
    const inputType = node.getAttribute('type')?.toLowerCase();

    if (inputType === 'submit') {
        addToolTip(
            node,
            node,
            selectedNode,
            navigationData,
            false,
            false,
            false,
            translate('highLightText'),
            false,
            true,
        );
        invokeNextNode(node, timeToInvoke);
        return;
    }

    if (inputType === 'text') {
        handleTextInput(context);
        return;
    }

    if (inputType === 'date') {
        addToolTip(
            node,
            node,
            selectedNode,
            navigationData,
            false,
            false,
            false,
        );
        return;
    }

    addToolTip(
        node,
        node.parentNode,
        selectedNode,
        navigationData,
        false,
        false,
        true,
    );
};
