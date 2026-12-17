import { addToolTip } from '../../notification';
import { translate } from '../../translate';
import { invokeNextNode } from '../invokeNextNode';
import { PlaybackActionContext } from './types';

export const handleButtonAction = ({
    node,
    selectedNode,
    navigationData,
    timeToInvoke,
}: PlaybackActionContext): void => {
    if (node.getAttribute('aria-label')?.toLowerCase() === 'open calendar') {
        addToolTip(
            node,
            node.parentNode,
            selectedNode,
            navigationData,
            true,
            false,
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
