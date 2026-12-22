/**
 * Escapes a CSS identifier token using `CSS.escape` when available, or a
 * CSSOM-compatible fallback for environments such as jsdom.
 */
export const escapeCssIdentifier = (token: string): string => {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
        return CSS.escape(token);
    }

    const length = token.length;
    let result = '';
    for (let index = 0; index < length; index++) {
        const codeUnit = token.charCodeAt(index);
        if (codeUnit === 0x0000) {
            result += '\uFFFD';
            continue;
        }
        if (
            (codeUnit >= 0x0001 && codeUnit <= 0x001f) ||
            codeUnit === 0x007f ||
            (index === 0 && codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
            (index === 1 &&
                codeUnit >= 0x0030 &&
                codeUnit <= 0x0039 &&
                token.charCodeAt(0) === 0x002d)
        ) {
            result += `\\${codeUnit.toString(16)} `;
            continue;
        }
        if (index === 0 && length === 1 && codeUnit === 0x002d) {
            result += '\\-';
            continue;
        }
        if (
            codeUnit >= 0x0080 ||
            codeUnit === 0x002d ||
            codeUnit === 0x005f ||
            (codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
            (codeUnit >= 0x0041 && codeUnit <= 0x005a) ||
            (codeUnit >= 0x0061 && codeUnit <= 0x007a)
        ) {
            result += token.charAt(index);
            continue;
        }
        result += `\\${token.charAt(index)}`;
    }
    return result;
};

/**
 * Escapes a value for safe interpolation inside a double-quoted CSS attribute
 * selector (`[attr="..."]`), including control characters `\n`, `\r`, `\f`.
 */
export const escapeCssAttrValue = (value: string): string =>
    value
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\a ')
        .replace(/\r/g, '\\d ')
        .replace(/\f/g, '\\c ');
