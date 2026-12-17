import { CONFIG } from '../../../config';
import { addToolTip } from '../../notification';
import { PlaybackActionContext } from './types';

export const handleTextareaAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    CONFIG.playNextAction = false;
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

export const handleSelectAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    addToolTip(node, node, selectedNode, navigationData, false, false, true);
};

export const handleOptionAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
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

export const handleCheckboxTagAction = ({
    node,
    selectedNode,
    navigationData,
}: PlaybackActionContext): void => {
    addToolTip(node, node, selectedNode, navigationData, false, false, true);
};
