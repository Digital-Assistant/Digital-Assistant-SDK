import { addToolTip } from '../../notification';
import { PlaybackActionContext } from './types';

export const handleCkeditorAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    addToolTip(node, node, selectedNode, navigationData, true, false);
};

export const handleNgSelectAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    addToolTip(node, node, selectedNode, navigationData, false, false);
};
