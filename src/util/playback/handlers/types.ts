export interface PlaybackActionContext {
    node: HTMLElement;
    selectedNode: unknown;
    navigationData: unknown;
    timeToInvoke: number;
}

export type PlaybackActionHandler = (context: PlaybackActionContext) => void;

export const getAncestor = (node: Node, depth: number): ParentNode | null => {
    let current: Node | null = node;
    for (let i = 0; i < depth; i++) {
        current = current?.parentNode ?? null;
    }
    return current as ParentNode | null;
};
