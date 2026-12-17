import { inArray } from '../../inArray';
import { nodeConfig } from '../../node';
import { addToolTip } from '../../notification';
import { translate } from '../../translate';
import { invokeNextNode } from '../invokeNextNode';
import { PlaybackActionContext } from './types';

const isSpecialInputNode = (node: HTMLElement): boolean => {
    if (!node.classList) {
        return false;
    }
    for (const val of Array.from(node.classList)) {
        if (inArray(val, nodeConfig.specialInputClickClassNames)) {
            return true;
        }
    }
    return false;
};

export const handleDefaultAction = ({
    node,
    selectedNode,
    navigationData,
    timeToInvoke,
}: PlaybackActionContext): void => {
    if (isSpecialInputNode(node)) {
        addToolTip(node, node, selectedNode, navigationData, true, false);
    } else {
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
    }
    invokeNextNode(node, timeToInvoke);
};
