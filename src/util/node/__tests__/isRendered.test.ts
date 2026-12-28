import {
    isExcludedPlaybackElement,
    isRendered,
    preferRenderedCandidates,
} from '../isRendered';

const mockRenderedRect = (element: HTMLElement, rendered: boolean): void => {
    Object.defineProperty(element, 'getClientRects', {
        configurable: true,
        value: () =>
            rendered
                ? ([
                      {
                          top: 10,
                          left: 10,
                          width: 100,
                          height: 30,
                          right: 110,
                          bottom: 40,
                          x: 10,
                          y: 10,
                          toJSON: () => ({}),
                      },
                  ] as unknown as DOMRectList)
                : ([] as unknown as DOMRectList),
    });
};

describe('isRendered', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        jest.restoreAllMocks();
    });

    it('excludes null, #udan-react-root, .uda_exclude, [udaIgnoreClick], and [inert] elements', () => {
        expect(isExcludedPlaybackElement(null)).toBe(true);
        expect(isExcludedPlaybackElement(undefined)).toBe(true);

        const udaRoot = document.createElement('div');
        udaRoot.id = 'udan-react-root';
        const udaBtn = document.createElement('button');
        udaRoot.appendChild(udaBtn);

        const excludeWrap = document.createElement('div');
        excludeWrap.className = 'uda_exclude';
        const excludeBtn = document.createElement('button');
        excludeWrap.appendChild(excludeBtn);

        const ignoreBtn = document.createElement('button');
        ignoreBtn.setAttribute('udaIgnoreClick', 'true');

        const ignoreContainer = document.createElement('div');
        ignoreContainer.id = 'content';
        ignoreContainer.setAttribute('udaIgnoreClick', 'true');
        const childInsideIgnoreContainer = document.createElement('button');
        ignoreContainer.appendChild(childInsideIgnoreContainer);

        const inertWrap = document.createElement('div');
        inertWrap.setAttribute('inert', '');
        const inertBtn = document.createElement('button');
        inertWrap.appendChild(inertBtn);

        const normalBtn = document.createElement('button');
        document.body.append(
            udaRoot,
            excludeWrap,
            ignoreBtn,
            ignoreContainer,
            inertWrap,
            normalBtn,
        );

        expect(isExcludedPlaybackElement(udaBtn)).toBe(true);
        expect(isExcludedPlaybackElement(excludeBtn)).toBe(true);
        // [udaIgnoreClick] is self-only: excludes the element itself, not interactive descendants inside #content/.tabs
        expect(isExcludedPlaybackElement(ignoreBtn)).toBe(true);
        expect(isExcludedPlaybackElement(ignoreContainer)).toBe(true);
        expect(isExcludedPlaybackElement(childInsideIgnoreContainer)).toBe(
            false,
        );
        expect(isExcludedPlaybackElement(inertBtn)).toBe(true);
        expect(isExcludedPlaybackElement(normalBtn)).toBe(false);
    });

    it('excludes elements inside a same-origin iframe hosted inside .uda_exclude or [inert]', () => {
        const excludeWrap = document.createElement('div');
        excludeWrap.className = 'uda_exclude';
        const iframe = document.createElement('iframe');
        excludeWrap.appendChild(iframe);
        document.body.appendChild(excludeWrap);

        const iframeBtn = iframe.contentDocument!.createElement('button');
        iframe.contentDocument!.body.appendChild(iframeBtn);

        expect(isExcludedPlaybackElement(iframeBtn)).toBe(true);
    });

    it('excludes elements inside an open ShadowRoot hosted by #udan-react-root', () => {
        const host = document.createElement('div');
        host.id = 'udan-react-root';
        document.body.appendChild(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const shadowBtn = document.createElement('button');
        shadow.appendChild(shadowBtn);

        expect(isExcludedPlaybackElement(shadowBtn)).toBe(true);
        expect(isRendered(shadowBtn)).toBe(false);
    });

    it('detects rendered elements while rejecting display:none and visibility:hidden/collapse', () => {
        const visibleBtn = document.createElement('button');
        const opacityZeroInput = document.createElement('input');
        opacityZeroInput.type = 'checkbox';
        opacityZeroInput.style.opacity = '0';

        const displayNoneBtn = document.createElement('button');
        displayNoneBtn.style.display = 'none';

        const visibilityHiddenBtn = document.createElement('button');
        visibilityHiddenBtn.style.visibility = 'hidden';

        const visibilityCollapseBtn = document.createElement('button');
        visibilityCollapseBtn.style.visibility = 'collapse';

        document.body.append(
            visibleBtn,
            opacityZeroInput,
            displayNoneBtn,
            visibilityHiddenBtn,
            visibilityCollapseBtn,
        );

        mockRenderedRect(visibleBtn, true);
        mockRenderedRect(opacityZeroInput, true);
        mockRenderedRect(displayNoneBtn, false);
        mockRenderedRect(visibilityHiddenBtn, true);
        mockRenderedRect(visibilityCollapseBtn, true);

        expect(isRendered(visibleBtn)).toBe(true);
        // Never filter on opacity
        expect(isRendered(opacityZeroInput)).toBe(true);
        expect(isRendered(displayNoneBtn)).toBe(false);
        expect(isRendered(visibilityHiddenBtn)).toBe(false);
        expect(isRendered(visibilityCollapseBtn)).toBe(false);
    });

    it('prefers rendered candidates and drops hidden/excluded duplicates when any rendered candidate exists', () => {
        const hiddenDup = document.createElement('button');
        hiddenDup.style.display = 'none';
        const visibleTarget = document.createElement('button');
        const excludedWrap = document.createElement('div');
        excludedWrap.className = 'uda_exclude';
        const excludedDup = document.createElement('button');
        excludedWrap.appendChild(excludedDup);

        document.body.append(hiddenDup, excludedWrap, visibleTarget);
        mockRenderedRect(hiddenDup, false);
        mockRenderedRect(excludedDup, true);
        mockRenderedRect(visibleTarget, true);

        const result = preferRenderedCandidates([
            hiddenDup,
            excludedDup,
            visibleTarget,
        ]);

        expect(result.candidates).toEqual([visibleTarget]);
        expect(result.usedRenderedFilter).toBe(true);
        expect(result.eligibleCount).toBe(2);
        expect(result.renderedCount).toBe(1);
    });

    it('falls back to non-excluded hidden candidates when zero candidates are rendered', () => {
        const hiddenCheckbox = document.createElement('input');
        hiddenCheckbox.type = 'checkbox';
        hiddenCheckbox.style.display = 'none';

        const inertWrap = document.createElement('div');
        inertWrap.setAttribute('inert', '');
        const inertCheckbox = document.createElement('input');
        inertCheckbox.type = 'checkbox';
        inertWrap.appendChild(inertCheckbox);

        document.body.append(hiddenCheckbox, inertWrap);
        mockRenderedRect(hiddenCheckbox, false);
        mockRenderedRect(inertCheckbox, false);

        const result = preferRenderedCandidates([
            hiddenCheckbox,
            inertCheckbox,
        ]);

        expect(result.candidates).toEqual([hiddenCheckbox]);
        expect(result.usedRenderedFilter).toBe(false);
        expect(result.eligibleCount).toBe(1);
        expect(result.renderedCount).toBe(0);
    });

    it('treats udaIgnoreClick="false"/"0" as eligible while excluding ancestor JS .inert = true', () => {
        const falseWrap = document.createElement('div');
        falseWrap.setAttribute('udaIgnoreClick', 'false');
        const btnA = document.createElement('button');
        falseWrap.appendChild(btnA);

        const zeroWrap = document.createElement('div');
        zeroWrap.setAttribute('udaIgnoreClick', '0');
        const btnB = document.createElement('button');
        zeroWrap.appendChild(btnB);

        const jsInertAncestor = document.createElement(
            'div',
        ) as HTMLDivElement & {
            inert?: boolean;
        };
        jsInertAncestor.inert = true;
        const innerWrap = document.createElement('div');
        const btnC = document.createElement('button');
        innerWrap.appendChild(btnC);
        jsInertAncestor.appendChild(innerWrap);

        document.body.append(falseWrap, zeroWrap, jsInertAncestor);

        expect(isExcludedPlaybackElement(btnA)).toBe(false);
        expect(isExcludedPlaybackElement(btnB)).toBe(false);
        expect(isExcludedPlaybackElement(btnC)).toBe(true);
    });

    it('treats display:contents elements with rendered children or rendered parent text as rendered', () => {
        const wrapper = document.createElement('div');
        const contentsEl = document.createElement('div');
        contentsEl.style.display = 'contents';
        const childSpan = document.createElement('span');
        childSpan.textContent = 'Visible Child';
        contentsEl.appendChild(childSpan);
        wrapper.appendChild(contentsEl);
        document.body.appendChild(wrapper);

        mockRenderedRect(wrapper, true);
        mockRenderedRect(contentsEl, false);
        mockRenderedRect(childSpan, true);

        expect(isRendered(contentsEl)).toBe(true);

        // Hidden child inside display:contents with display:none parent is not rendered
        const hiddenParent = document.createElement('div');
        hiddenParent.style.display = 'none';
        const hiddenContents = document.createElement('div');
        hiddenContents.style.display = 'contents';
        hiddenContents.textContent = 'Hidden';
        hiddenParent.appendChild(hiddenContents);
        document.body.appendChild(hiddenParent);

        mockRenderedRect(hiddenParent, false);
        mockRenderedRect(hiddenContents, false);
        expect(isRendered(hiddenContents)).toBe(false);
    });
});
