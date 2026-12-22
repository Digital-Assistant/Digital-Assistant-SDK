import {
    buildNodeLocator,
    buildStructuralCssPath,
    computeRowTextHash,
    computeSiblingPosition,
    detectPositionMode,
    hashNormalizedText,
    isDynamicId,
    stripPersonalLocatorFields,
} from '../nodeLocator';
import type { RecordedObjectData } from '../../../models/RecordedObjectData';

describe('nodeLocator', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        jest.restoreAllMocks();
    });

    it('produces deterministic SHA-256 hashes of normalized text and omits empty strings', () => {
        // Known FIPS 180-4 SHA-256 digest of "abc"
        expect(hashNormalizedText('  ABC  ')).toBe(
            'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        );
        expect(hashNormalizedText('Order   #103')).toBe(
            hashNormalizedText('order #103'),
        );
        expect(hashNormalizedText('   ')).toBeUndefined();
    });

    it('classifies framework-generated IDs as dynamic and semantic IDs as stable', () => {
        expect(isDynamicId('mat-input-12')).toBe(true);
        expect(isDynamicId(':r1a:')).toBe(true);
        expect(isDynamicId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
        expect(isDynamicId('12345')).toBe(true);
        expect(isDynamicId('mui-42')).toBe(true);

        expect(isDynamicId('submit-order-btn')).toBe(false);
        expect(isDynamicId('checkout-form')).toBe(false);
        expect(isDynamicId('')).toBe(false);
    });

    it('detects fixed, sticky, and static position modes across ancestors', () => {
        const fixedHeader = document.createElement('header');
        fixedHeader.style.position = 'fixed';
        const fixedBtn = document.createElement('button');
        fixedHeader.appendChild(fixedBtn);

        const stickyNav = document.createElement('nav');
        stickyNav.style.position = 'sticky';
        const stickyBtn = document.createElement('button');
        stickyNav.appendChild(stickyBtn);

        const staticBtn = document.createElement('button');
        document.body.append(fixedHeader, stickyNav, staticBtn);

        expect(detectPositionMode(fixedBtn)).toBe('fixed');
        expect(detectPositionMode(stickyBtn)).toBe('sticky');
        expect(detectPositionMode(staticBtn)).toBe('static');
        expect(detectPositionMode(null)).toBe('static');
    });

    it('computes privacy-safe rowTextHash for table rows and omits it when isPersonal is true', () => {
        document.body.innerHTML = `
            <table id="orders">
                <tbody>
                    <tr><td>Order #101</td><td><button type="button">Edit</button></td></tr>
                    <tr><td>Order #102</td><td><button type="button">Edit</button></td></tr>
                </tbody>
            </table>
        `;
        const buttons = document.querySelectorAll('button');
        const hash1 = computeRowTextHash(buttons[0]);
        const hash2 = computeRowTextHash(buttons[1]);

        expect(hash1).toMatch(/^sha256:[0-9a-f]{64}$/);
        expect(hash2).toMatch(/^sha256:[0-9a-f]{64}$/);
        expect(hash1).not.toBe(hash2);

        const regular = buildNodeLocator(buttons[1], { isPersonal: false });
        expect(regular.locator.version).toBe(2);
        expect(regular.locator.context?.rowTextHash).toBe(hash2);
        expect(regular.locator.context?.siblingIndex).toBe(1);
        expect(regular.locator.context?.siblingTotal).toBe(2);
        expect(regular.clickedpath).toContain('#orders');
        expect(regular.clickedpath).not.toContain('Order #102');

        const personal = buildNodeLocator(buttons[1], { isPersonal: true });
        expect(personal.locator.context?.rowTextHash).toBeUndefined();
    });

    it('builds escaped structural CSS paths without visible text and supports data-testid anchors', () => {
        document.body.innerHTML = `
            <section data-testid="billing:card/1">
                <div><button id="save:btn/2" type="button">Sensitive Text</button></div>
            </section>
        `;
        const btn = document.querySelector('button') as HTMLButtonElement;
        const path = buildStructuralCssPath(btn);

        expect(path).toBe('#save\\:btn\\/2');
        expect(path).not.toContain('Sensitive');
        expect(document.querySelector(path)).toBe(btn);
    });

    it('computes siblingIndex and siblingTotal among same-tag same-label siblings', () => {
        document.body.innerHTML = `
            <div>
                <button type="button">Delete</button>
                <button type="button">Save</button>
                <button type="button">Delete</button>
            </div>
        `;
        const buttons = document.querySelectorAll('button');
        expect(computeSiblingPosition(buttons[0])).toEqual({
            siblingIndex: 0,
            siblingTotal: 2,
        });
        expect(computeSiblingPosition(buttons[2])).toEqual({
            siblingIndex: 1,
            siblingTotal: 2,
        });
    });

    it('strips rowTextHash via stripPersonalLocatorFields without mutating other locator fields', () => {
        const obj: RecordedObjectData = {
            locator: {
                version: 2,
                cssPath:
                    '#orders > tbody > tr:nth-of-type(2) > td:nth-of-type(2) > button',
                context: {
                    rowTextHash: 'sha256:abc',
                    siblingIndex: 1,
                    siblingTotal: 3,
                },
            },
        };
        stripPersonalLocatorFields(obj);
        expect(obj.locator?.context?.rowTextHash).toBeUndefined();
        expect(obj.locator?.context?.siblingIndex).toBe(1);
        expect(obj.locator?.cssPath).toBeDefined();
    });

    it('returns empty cssPath for disconnected or Shadow DOM elements and disambiguates duplicate data-testid siblings', () => {
        const detached = document.createElement('button');
        expect(buildStructuralCssPath(detached)).toBe('');

        const shadowHost = document.createElement('div');
        document.body.appendChild(shadowHost);
        const shadow = shadowHost.attachShadow({ mode: 'open' });
        const shadowBtn = document.createElement('button');
        shadow.appendChild(shadowBtn);
        expect(buildStructuralCssPath(shadowBtn)).toBe('');

        document.body.innerHTML = `
            <div id="dup-wrap">
                <button data-testid="dup">First</button>
                <button data-testid="dup">Second</button>
            </div>
        `;
        const buttons = document.querySelectorAll('button');
        const pathSecond = buildStructuralCssPath(buttons[1]);
        expect(pathSecond).toBe('#dup-wrap > button:nth-of-type(2)');
        expect(document.querySelectorAll(pathSecond).length).toBe(1);
        expect(document.querySelector(pathSecond)).toBe(buttons[1]);
        expect(isDynamicId('mat-mdc-input-7')).toBe(true);
    });
});
