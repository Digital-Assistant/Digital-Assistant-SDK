import { getClickedInputLabels } from '../getClickedInputLabels';
import { getLabelsForInputElement } from '../getLabelsForInputElement';
import { getSelectedTextFromSelectBox } from '../getSelectedTextFromSelectBox';
import { getNodeLabels } from '../getNodeLabels';

jest.mock('../getLabelsForInputElement');
jest.mock('../getSelectedTextFromSelectBox');
jest.mock('../getNodeLabels');

describe('getClickedInputLabels', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (getLabelsForInputElement as jest.Mock).mockReturnValue('');
        (getSelectedTextFromSelectBox as jest.Mock).mockReturnValue('');
        (getNodeLabels as jest.Mock).mockReturnValue([]);
    });

    it('should return null when node is null or undefined', () => {
        expect(
            getClickedInputLabels(null as unknown as HTMLElement),
        ).toBeNull();
    });

    it('should return label immediately when getLabelsForInputElement finds one', () => {
        const element = document.createElement('input');
        (getLabelsForInputElement as jest.Mock).mockReturnValue('Username');

        expect(getClickedInputLabels(element)).toBe('Username');
        expect(getNodeLabels).not.toHaveBeenCalled();
    });

    it('should fall back when getLabelsForInputElement throws', () => {
        const element = document.createElement('input');
        (getLabelsForInputElement as jest.Mock).mockImplementation(() => {
            throw new Error('label lookup failed');
        });
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Fallback' }]);

        expect(getClickedInputLabels(element)).toBe('Fallback');
    });

    it('should get clicked input labels for input without type', () => {
        const element = document.createElement('input');
        (getNodeLabels as jest.Mock).mockReturnValue([
            { text: 'First' },
            { text: 'Second' },
        ]);

        expect(getClickedInputLabels(element)).toBe('First,Second');
        expect(getNodeLabels).toHaveBeenCalledWith(
            element,
            [],
            1,
            true,
            true,
            true,
        );
    });

    it('should get clicked input labels for typed input', () => {
        const element = document.createElement('input');
        element.setAttribute('type', 'email');
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Email' }]);

        expect(getClickedInputLabels(element)).toBe('Email');
        expect(getNodeLabels).toHaveBeenCalledWith(
            element,
            [],
            1,
            true,
            true,
            true,
        );
    });

    it('should get labels for select when selectchange is true', () => {
        const select = document.createElement('select');
        (getSelectedTextFromSelectBox as jest.Mock).mockReturnValue('Option A');

        expect(getClickedInputLabels(select, false, true)).toBe('Option A');
        expect(getSelectedTextFromSelectBox).toHaveBeenCalledWith(select);
        expect(getNodeLabels).not.toHaveBeenCalled();
    });

    it('should get labels for select when selectchange is false', () => {
        const select = document.createElement('select');
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Country' }]);

        expect(getClickedInputLabels(select, false, false)).toBe('Country');
        expect(getNodeLabels).toHaveBeenCalledWith(
            select,
            [],
            1,
            true,
            false,
            true,
        );
    });

    it('should get labels for textarea', () => {
        const textarea = document.createElement('textarea');
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Comments' }]);

        expect(getClickedInputLabels(textarea)).toBe('Comments');
        expect(getNodeLabels).toHaveBeenCalledWith(
            textarea,
            [],
            1,
            true,
            true,
            true,
        );
    });

    it('should get labels for img without child labels', () => {
        const img = document.createElement('img');
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Logo' }]);

        expect(getClickedInputLabels(img)).toBe('Logo');
        expect(getNodeLabels).toHaveBeenCalledWith(
            img,
            [],
            1,
            true,
            false,
            true,
        );
    });

    it('should return innerText directly for leaf default elements', () => {
        const button = document.createElement('button');
        Object.defineProperty(button, 'innerText', {
            value: 'Submit',
            configurable: true,
        });

        expect(getClickedInputLabels(button)).toBe('Submit');
        expect(getNodeLabels).not.toHaveBeenCalled();
    });

    it('should query node labels for default elements with children', () => {
        const div = document.createElement('div');
        div.appendChild(document.createElement('span'));
        (getNodeLabels as jest.Mock).mockReturnValue([{ text: 'Nested' }]);

        expect(getClickedInputLabels(div)).toBe('Nested');
        expect(getNodeLabels).toHaveBeenCalledWith(
            div,
            [],
            1,
            false,
            true,
            true,
        );
    });

    it('should return empty string when no text labels are found', () => {
        const element = document.createElement('input');
        (getNodeLabels as jest.Mock).mockReturnValue([]);

        expect(getClickedInputLabels(element)).toBe('');
    });
});
