/**
 * @file Toggles(squeeze) content body element width
 */
import { initSpecialNodes } from '../node';

/**
 * Toggles(squeeze) content body element width
 * @param hide
 */
export const squeezeBody = async (hide: boolean) => {
    try {
        await initSpecialNodes();
        if (
            typeof window === 'undefined' ||
            typeof document === 'undefined' ||
            !document.body?.style
        ) {
            return;
        }
        if (!window.UDAGlobalConfig?.enableOverlay) {
            const documentBody = document.body;
            if (!hide) {
                documentBody.style.maxWidth = '77%';
                documentBody.style.minWidth = '77%';
                documentBody.style.float = 'left';
            } else {
                documentBody.style.maxWidth = '100%';
                documentBody.style.minWidth = '100%';
                documentBody.style.float = 'none';
            }
        }
    } catch (err) {
        console.error('Error squeezing document body:', err);
    }
};
