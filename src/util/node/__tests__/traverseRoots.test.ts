import {
    collectElementsForRecording,
    collectSearchRoots,
    getElementsByTagNameDeep,
    getTopLevelViewportRect,
    querySelectorAllDeep,
} from '../traverseRoots';

describe('traverseRoots', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        jest.restoreAllMocks();
    });

    it('traverses nested open Shadow DOM hosts while skipping #udan-react-root and .uda_exclude', () => {
        const udaRoot = document.createElement('div');
        udaRoot.id = 'udan-react-root';
        const udaShadow = udaRoot.attachShadow({ mode: 'open' });
        const udaBtn = document.createElement('button');
        udaBtn.className = 'shared-btn';
        udaShadow.appendChild(udaBtn);

        const excludedHost = document.createElement('div');
        excludedHost.className = 'uda_exclude';
        const excludedShadow = excludedHost.attachShadow({ mode: 'open' });
        const excludedBtn = document.createElement('button');
        excludedBtn.className = 'shared-btn';
        excludedShadow.appendChild(excludedBtn);

        const appHost = document.createElement('div');
        appHost.id = 'app-host';
        const appShadow = appHost.attachShadow({ mode: 'open' });
        const innerHost = document.createElement('div');
        const innerShadow = innerHost.attachShadow({ mode: 'open' });
        const shadowBtn = document.createElement('button');
        shadowBtn.className = 'shared-btn';
        innerShadow.appendChild(shadowBtn);
        appShadow.appendChild(innerHost);

        const lightBtn = document.createElement('button');
        lightBtn.className = 'shared-btn';

        document.body.append(udaRoot, excludedHost, appHost, lightBtn);

        const roots = collectSearchRoots(document);
        expect(roots).toContain(document);
        expect(roots).toContain(appShadow);
        expect(roots).toContain(innerShadow);
        expect(roots).not.toContain(udaShadow);
        expect(roots).not.toContain(excludedShadow);

        const qsaMatches = querySelectorAllDeep('button.shared-btn', document);
        expect(qsaMatches).toEqual([lightBtn, shadowBtn]);

        const tagMatches = getElementsByTagNameDeep('BUTTON', document);
        expect(tagMatches).toEqual([lightBtn, shadowBtn]);

        const recordingEls = collectElementsForRecording(document.body);
        expect(recordingEls).toContain(shadowBtn);
        expect(recordingEls).not.toContain(udaBtn);
        expect(recordingEls).not.toContain(excludedBtn);
    });

    it('traverses same-origin iframes and safely ignores cross-origin SecurityError iframes', () => {
        const sameOriginIframe = document.createElement('iframe');
        const crossOriginIframe = document.createElement('iframe');
        document.body.append(sameOriginIframe, crossOriginIframe);

        const iframeDoc = sameOriginIframe.contentDocument;
        expect(iframeDoc).not.toBeNull();
        const iframeBtn = iframeDoc!.createElement('button');
        iframeBtn.className = 'frame-action';
        iframeDoc!.body.appendChild(iframeBtn);

        Object.defineProperty(crossOriginIframe, 'contentDocument', {
            configurable: true,
            get() {
                throw new DOMException('Blocked cross-origin', 'SecurityError');
            },
        });

        expect(querySelectorAllDeep('button.frame-action', document)).toEqual([
            iframeBtn,
        ]);
        expect(getElementsByTagNameDeep('BUTTON', document)).toEqual([
            iframeBtn,
        ]);
        expect(collectElementsForRecording(document.body)).toContain(iframeBtn);
    });

    it('returns empty arrays safely when root document or selector is missing', () => {
        expect(collectSearchRoots(null)).toEqual([]);
        expect(querySelectorAllDeep('', document)).toEqual([]);
        expect(querySelectorAllDeep('button', null)).toEqual([]);
        expect(getElementsByTagNameDeep('', document)).toEqual([]);
        expect(getElementsByTagNameDeep('   ', document)).toEqual([]);
        expect(collectElementsForRecording(null)).toEqual([]);
    });

    it('finds Shadow DOM and iframes nested >12 light-DOM levels deep, skips excluded light-DOM elements, and does not prune [udaIgnoreClick] containers', () => {
        // Build 15 levels of light-DOM wrappers inside a container marked udaIgnoreClick="true" (like #content)
        const contentRoot = document.createElement('div');
        contentRoot.id = 'content';
        contentRoot.setAttribute('udaIgnoreClick', 'true');
        let current: HTMLElement = contentRoot;
        for (let i = 0; i < 15; i++) {
            const div = document.createElement('div');
            current.appendChild(div);
            current = div;
        }

        const deepHost = document.createElement('div');
        const deepShadow = deepHost.attachShadow({ mode: 'open' });
        const deepShadowBtn = document.createElement('button');
        deepShadowBtn.className = 'deep-target';
        deepShadow.appendChild(deepShadowBtn);

        const deepIframe = document.createElement('iframe');
        current.append(deepHost, deepIframe);

        const excludedLightWrap = document.createElement('div');
        excludedLightWrap.className = 'uda_exclude';
        const excludedLightBtn = document.createElement('button');
        excludedLightWrap.appendChild(excludedLightBtn);

        document.body.append(contentRoot, excludedLightWrap);

        const deepIframeBtn =
            deepIframe.contentDocument!.createElement('button');
        deepIframeBtn.className = 'deep-target';
        deepIframe.contentDocument!.body.appendChild(deepIframeBtn);

        const qsaMatches = querySelectorAllDeep('button.deep-target', document);
        expect(qsaMatches).toEqual([deepShadowBtn, deepIframeBtn]);

        const recordingEls = collectElementsForRecording(document.body);
        expect(recordingEls).toContain(deepShadowBtn);
        expect(recordingEls).toContain(deepIframeBtn);
        expect(recordingEls).not.toContain(contentRoot);
        expect(recordingEls).not.toContain(excludedLightBtn);

        // Verify cross-frame viewport rect translation accumulates frameElement offset
        jest.spyOn(deepIframe, 'getBoundingClientRect').mockReturnValue({
            left: 100,
            top: 200,
            width: 400,
            height: 300,
            right: 500,
            bottom: 500,
            x: 100,
            y: 200,
            toJSON: () => ({}),
        } as DOMRect);
        jest.spyOn(deepIframeBtn, 'getBoundingClientRect').mockReturnValue({
            left: 30,
            top: 40,
            width: 80,
            height: 32,
            right: 110,
            bottom: 72,
            x: 30,
            y: 40,
            toJSON: () => ({}),
        } as DOMRect);

        const topRect = getTopLevelViewportRect(deepIframeBtn);
        expect(topRect.left).toBe(130);
        expect(topRect.top).toBe(240);
        expect(topRect.width).toBe(80);
        expect(topRect.height).toBe(32);
    });
});
