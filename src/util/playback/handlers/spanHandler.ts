import { addToolTip } from '../../notification';
import { translate } from '../../translate';
import { invokeNextNode } from '../invokeNextNode';
import { getAncestor, PlaybackActionContext } from './types';

export const handleSpanAction = ({
    node,
    selectedNode,
    navigationData,
    timeToInvoke,
}: PlaybackActionContext): void => {
    if (node.classList?.contains('select2-selection')) {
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

    if (
        node.classList?.contains('radio') &&
        node.classList?.contains('replacement')
    ) {
        addToolTip(
            node,
            getAncestor(node, 2),
            selectedNode,
            navigationData,
            false,
            false,
            true,
        );
        return;
    }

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
};
