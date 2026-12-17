import { initSpecialNodes } from '../initSpecialNodes';
import { fetchSpecialNodes } from '../../../services/SearchService';
import { CONFIG } from '../../../config/constants';

jest.mock('../../../services/SearchService', () => ({
    fetchSpecialNodes: jest.fn(),
}));

describe('initSpecialNodes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';
        (fetchSpecialNodes as jest.Mock).mockResolvedValue({
            exclude: { tags: ['svg', 'script'] },
        });
    });

    it('should initialize special nodes', async () => {
        const specialNodes = initSpecialNodes();
        expect(specialNodes).toBeDefined();
        await specialNodes;
        expect(fetchSpecialNodes).toHaveBeenCalledTimes(1);
    });

    it('adds UDA_CLICK_IGNORE_CLASS to non-excluded UDA container children and skips excluded or already-marked nodes', async () => {
        const container = document.createElement('div');
        container.className = CONFIG.UDA_CONTAINER_CLASS;

        const button = document.createElement('button');
        button.className = 'uda-btn';

        const alreadyIgnored = document.createElement('span');
        alreadyIgnored.className = `label ${CONFIG.UDA_CLICK_IGNORE_CLASS}`;

        const excludedScript = document.createElement('script');

        container.appendChild(button);
        container.appendChild(alreadyIgnored);
        container.appendChild(excludedScript);
        document.body.appendChild(container);

        await initSpecialNodes();

        expect(window.udaSpecialNodes).toEqual({
            exclude: { tags: ['svg', 'script'] },
        });
        expect(button.className).toContain(CONFIG.UDA_CLICK_IGNORE_CLASS);
        expect(
            alreadyIgnored.className.split(CONFIG.UDA_CLICK_IGNORE_CLASS)
                .length - 1,
        ).toBe(1);
        expect(excludedScript.className).not.toContain(
            CONFIG.UDA_CLICK_IGNORE_CLASS,
        );
    });

    it('swallows fetch errors without throwing unhandled rejections', async () => {
        (fetchSpecialNodes as jest.Mock).mockRejectedValueOnce(
            new Error('Network down'),
        );

        await expect(initSpecialNodes()).resolves.toBeUndefined();
    });
});
