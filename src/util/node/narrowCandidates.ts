import type {
    RecordedObjectData,
    SerializedDomNode,
} from '../../models/RecordedObjectData';
import { getClickedInputLabels } from './getClickedInputLabels';
import { computeRowTextHash, computeSiblingPositionMap } from './nodeLocator';

/**
 * Minimal shape of a recorded click step passed into candidate narrowing.
 */
export interface RecordedNodeLike {
    clickednodename?: string;
    node?: {
        clickednodename?: string;
        [key: string]: unknown;
    } | null;
    [key: string]: unknown;
}

const normalizeWhitespaceAndCase = (value: unknown): string => {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
};

const getTrimmedString = (value: unknown): string =>
    typeof value === 'string' ? value.trim() : '';

const getRecordedField = (
    recordedElement: SerializedDomNode | null | undefined,
    key: string,
): string => {
    if (!recordedElement) {
        return '';
    }
    return (
        getTrimmedString(recordedElement.attributes?.[key]) ||
        getTrimmedString(recordedElement[key])
    );
};

const getRecordedHrefs = (
    recordedElement: SerializedDomNode | null | undefined,
): string[] => {
    if (!recordedElement) {
        return [];
    }
    const candidates = [
        getTrimmedString(recordedElement.href),
        getTrimmedString(recordedElement.attributes?.href),
    ].filter((value) => value !== '');
    return Array.from(new Set(candidates));
};

const getCandidateHrefs = (candidate: HTMLElement): string[] => {
    const rawHref = getTrimmedString(candidate.getAttribute('href'));
    const propHref =
        'href' in candidate &&
        typeof (candidate as HTMLAnchorElement).href === 'string'
            ? (candidate as HTMLAnchorElement).href.trim()
            : '';
    return [rawHref, propHref].filter((value) => value !== '');
};

const extractRelativeHref = (href: string): string => {
    try {
        const parsed = new URL(href, 'http://uda.invalid');
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return href;
        }
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return href;
    }
};

/**
 * Checks whether the serialized recorded element carries `targetClass` in its
 * `className` property or `attributes.class`.
 */
export const recordedHasClass = (
    recordedElement: SerializedDomNode | null | undefined,
    targetClass: string,
): boolean => {
    if (!recordedElement || !targetClass) {
        return false;
    }
    const classSources = [
        recordedElement.className,
        recordedElement.attributes?.class,
    ];
    return classSources.some(
        (source) =>
            typeof source === 'string' &&
            source.trim().split(/\s+/).includes(targetClass),
    );
};

const applyNonEmptyingFilter = (
    current: HTMLElement[],
    predicate: (candidate: HTMLElement) => boolean,
): HTMLElement[] => {
    const matched = current.filter(predicate);
    return matched.length > 0 ? matched : current;
};

const matchesHrefExact = (
    candidate: HTMLElement,
    recordedHrefs: string[],
): boolean => {
    const candidateHrefs = getCandidateHrefs(candidate);
    return candidateHrefs.some((candidateHref) =>
        recordedHrefs.includes(candidateHref),
    );
};

const matchesHrefRelative = (
    candidate: HTMLElement,
    recordedRelativeHrefs: string[],
): boolean => {
    const candidateHrefs = getCandidateHrefs(candidate);
    return candidateHrefs.some((candidateHref) =>
        recordedRelativeHrefs.includes(extractRelativeHref(candidateHref)),
    );
};

const matchesName = (candidate: HTMLElement, recordedName: string): boolean => {
    const attrName = getTrimmedString(candidate.getAttribute('name'));
    const propName =
        'name' in candidate &&
        typeof (candidate as HTMLInputElement).name === 'string'
            ? (candidate as HTMLInputElement).name.trim()
            : '';
    return attrName === recordedName || propName === recordedName;
};

/**
 * Successively narrows ambiguous candidate elements using non-emptying filters
 * in exact order: label (with guarded `.expand-button`), `href`, `name`,
 * `aria-label`, `title`, and `id`.
 */
export const narrowCandidates = (
    candidates: HTMLElement[],
    recordedNode?: RecordedNodeLike | null,
    recordedNodeData?: RecordedObjectData | null,
    isPersonalNode = false,
): HTMLElement[] => {
    if (!candidates || candidates.length <= 1) {
        return candidates ? [...candidates] : [];
    }

    let current = candidates.filter((candidate): candidate is HTMLElement =>
        Boolean(candidate),
    );
    if (current.length <= 1) {
        return current;
    }

    const recordedElement = recordedNodeData?.node;
    const recordedLabel =
        normalizeWhitespaceAndCase(recordedNodeData?.meta?.originalLabel) ||
        normalizeWhitespaceAndCase(recordedNode?.node?.clickednodename) ||
        normalizeWhitespaceAndCase(recordedNode?.clickednodename);
    const isExpandButton = recordedHasClass(recordedElement, 'expand-button');

    // 1. Label filter (prefer exact label match; fall back to .expand-button only when recorded element had it)
    if (recordedLabel !== '') {
        const labelMatched = current.filter(
            (candidate) =>
                normalizeWhitespaceAndCase(getClickedInputLabels(candidate)) ===
                recordedLabel,
        );
        if (labelMatched.length > 0) {
            current = labelMatched;
        } else if (isExpandButton) {
            current = applyNonEmptyingFilter(current, (candidate) =>
                Boolean(candidate.classList?.contains('expand-button')),
            );
        }
    } else if (isExpandButton) {
        current = applyNonEmptyingFilter(current, (candidate) =>
            Boolean(candidate.classList?.contains('expand-button')),
        );
    }

    if (current.length <= 1) {
        return current;
    }

    // 2. href filter (check both resolved node.href and attributes.href, then relative path/query/hash fallback)
    const recordedHrefs = getRecordedHrefs(recordedElement);
    if (recordedHrefs.length > 0) {
        const exactHrefMatched = current.filter((candidate) =>
            matchesHrefExact(candidate, recordedHrefs),
        );
        if (exactHrefMatched.length > 0) {
            current = exactHrefMatched;
        } else {
            const recordedRelativeHrefs = Array.from(
                new Set(recordedHrefs.map(extractRelativeHref)),
            );
            current = applyNonEmptyingFilter(current, (candidate) =>
                matchesHrefRelative(candidate, recordedRelativeHrefs),
            );
        }
        if (current.length <= 1) {
            return current;
        }
    }

    // 3. name filter
    const recordedName = getRecordedField(recordedElement, 'name');
    if (recordedName !== '') {
        current = applyNonEmptyingFilter(current, (candidate) =>
            matchesName(candidate, recordedName),
        );
        if (current.length <= 1) {
            return current;
        }
    }

    // 4a. aria-label filter
    const recordedAriaLabel = (
        getTrimmedString(recordedElement?.attributes?.['aria-label']) ||
        getTrimmedString(recordedElement?.ariaLabel)
    ).toLowerCase();
    if (recordedAriaLabel !== '') {
        current = applyNonEmptyingFilter(
            current,
            (candidate) =>
                getTrimmedString(
                    candidate.getAttribute('aria-label'),
                ).toLowerCase() === recordedAriaLabel,
        );
        if (current.length <= 1) {
            return current;
        }
    }

    // 4b. title filter
    const recordedTitle = getRecordedField(
        recordedElement,
        'title',
    ).toLowerCase();
    if (recordedTitle !== '') {
        current = applyNonEmptyingFilter(
            current,
            (candidate) =>
                getTrimmedString(
                    candidate.getAttribute('title') ?? candidate.title,
                ).toLowerCase() === recordedTitle,
        );
        if (current.length <= 1) {
            return current;
        }
    }

    // 5. id filter
    const recordedId = getRecordedField(recordedElement, 'id');
    if (recordedId !== '') {
        current = applyNonEmptyingFilter(current, (candidate) => {
            const candidateId = getTrimmedString(
                candidate.id || candidate.getAttribute('id'),
            );
            return candidateId === recordedId;
        });
        if (current.length <= 1) {
            return current;
        }
    }

    // 6. v2 privacy-safe row/container text hash filter (skipped for personal steps)
    const locatorContext = recordedNodeData?.locator?.context;
    const recordedRowHash = !isPersonalNode
        ? getTrimmedString(locatorContext?.rowTextHash)
        : '';
    if (recordedRowHash !== '') {
        current = applyNonEmptyingFilter(
            current,
            (candidate) => computeRowTextHash(candidate) === recordedRowHash,
        );
        if (current.length <= 1) {
            return current;
        }
    }

    // 7. v2 sibling index filter (only when total matching siblings on page is unchanged)
    const recordedSiblingIndex = locatorContext?.siblingIndex;
    const recordedSiblingTotal = locatorContext?.siblingTotal;
    if (
        typeof recordedSiblingIndex === 'number' &&
        typeof recordedSiblingTotal === 'number' &&
        recordedSiblingTotal > 0 &&
        recordedSiblingIndex >= 0 &&
        recordedSiblingIndex < recordedSiblingTotal
    ) {
        const siblingPositions = computeSiblingPositionMap(current);
        current = applyNonEmptyingFilter(current, (candidate) => {
            const pos = siblingPositions.get(candidate);
            return (
                Boolean(pos) &&
                pos!.siblingTotal === recordedSiblingTotal &&
                pos!.siblingIndex === recordedSiblingIndex
            );
        });
    }

    return current;
};

const BUTTON_INPUT_TYPES = new Set(['submit', 'button', 'reset']);

const isNavigationalHref = (href: string): boolean => {
    const trimmed = href.trim();
    if (trimmed === '' || trimmed === '#' || trimmed === '#!') {
        return false;
    }
    if (/^javascript:/i.test(trimmed)) {
        return false;
    }
    if (trimmed.endsWith('#') || trimmed.endsWith('#!')) {
        try {
            const parsed = new URL(trimmed, 'http://uda.invalid');
            if (
                parsed.hash === '' ||
                parsed.hash === '#' ||
                parsed.hash === '#!'
            ) {
                return false;
            }
        } catch {
            return false;
        }
    }
    return true;
};

const getNavigationalRecordedHrefs = (
    recordedElement: SerializedDomNode | null | undefined,
): string[] => {
    if (!recordedElement) {
        return [];
    }
    const rawAttrHref = getTrimmedString(recordedElement.attributes?.href);
    if (rawAttrHref !== '' && !isNavigationalHref(rawAttrHref)) {
        return [];
    }
    return getRecordedHrefs(recordedElement).filter(isNavigationalHref);
};

const isButtonInputType = (
    recordedElement: SerializedDomNode | null | undefined,
    candidate: HTMLElement,
): boolean => {
    const recordedType = getRecordedField(
        recordedElement,
        'type',
    ).toLowerCase();
    const candidateType = getTrimmedString(
        candidate.getAttribute('type') ??
            ('type' in candidate
                ? String((candidate as HTMLInputElement).type)
                : ''),
    ).toLowerCase();
    const effectiveType = recordedType || candidateType;
    return BUTTON_INPUT_TYPES.has(effectiveType);
};

/**
 * Returns `true` when `candidate` contradicts **every** identifying attribute
 * recorded for the step (`label`, navigational `href`, `name`, `aria-label`,
 * `title`, `placeholder`, `alt`, button `value`, `id`).
 *
 * When zero identifying attributes were recorded (or at least one attribute is
 * consistent), returns `false` so legitimate dynamic mutations (such as
 * regenerated IDs, Step Editing renames, or personal-data text changes) still
 * succeed.
 */
export const contradictsAllRecordedAttributes = (
    candidate: HTMLElement | null | undefined,
    recordedNode?: RecordedNodeLike | null,
    recordedNodeData?: RecordedObjectData | null,
    isPersonalNode = false,
): boolean => {
    if (!candidate) {
        return true;
    }

    const recordedElement = recordedNodeData?.node;
    let checkedAttributes = 0;
    let matchedAttributes = 0;

    // 1. Label / innerText check (skipped for personal nodes whose text is dynamic)
    if (!isPersonalNode) {
        const hasOriginalLabel =
            normalizeWhitespaceAndCase(
                recordedNodeData?.meta?.originalLabel,
            ) !== '';
        const rawRecordedLabel =
            normalizeWhitespaceAndCase(recordedNodeData?.meta?.originalLabel) ||
            normalizeWhitespaceAndCase(recordedNode?.node?.clickednodename) ||
            normalizeWhitespaceAndCase(recordedNode?.clickednodename);
        const normalizedDisplayText = normalizeWhitespaceAndCase(
            recordedNodeData?.meta?.displayText,
        );
        const recordedTagLower =
            typeof recordedElement?.nodeName === 'string'
                ? recordedElement.nodeName.trim().toLowerCase()
                : '';

        // Skip generic tag-name fallback labels ('DIV', 'I') and legacy Step Editing / special-node displayText renames.
        const isGenericTagLabel =
            rawRecordedLabel !== '' && rawRecordedLabel === recordedTagLower;
        const isEditedDisplayLabel =
            !hasOriginalLabel &&
            rawRecordedLabel !== '' &&
            normalizedDisplayText !== '' &&
            rawRecordedLabel === normalizedDisplayText;
        const recordedLabel =
            isGenericTagLabel || isEditedDisplayLabel ? '' : rawRecordedLabel;

        // Skip volatile <select> innerText (concatenated <option> list changes dynamically).
        const isSelectNode =
            recordedTagLower === 'select' ||
            candidate.nodeName.toLowerCase() === 'select';
        const recordedInnerText = isSelectNode
            ? ''
            : normalizeWhitespaceAndCase(recordedElement?.innerText);

        if (recordedLabel !== '' || recordedInnerText !== '') {
            checkedAttributes += 1;
            const candidateLabel = normalizeWhitespaceAndCase(
                getClickedInputLabels(candidate),
            );
            const rawCandidateText =
                typeof candidate.innerText === 'string' &&
                candidate.innerText.trim() !== ''
                    ? candidate.innerText
                    : candidate.textContent;
            const candidateInnerText =
                normalizeWhitespaceAndCase(rawCandidateText);
            const matchesExpandToggle =
                recordedHasClass(recordedElement, 'expand-button') &&
                Boolean(candidate.classList?.contains('expand-button'));

            const labelMatches =
                (recordedLabel !== '' &&
                    (candidateLabel === recordedLabel ||
                        candidateInnerText === recordedLabel)) ||
                (recordedInnerText !== '' &&
                    (candidateLabel === recordedInnerText ||
                        candidateInnerText === recordedInnerText)) ||
                matchesExpandToggle;

            if (labelMatches) {
                matchedAttributes += 1;
            }
        }
    }

    // 2. Navigational href check (ignores sentinel '#', '#!', and 'javascript:*' action links)
    const recordedHrefs = getNavigationalRecordedHrefs(recordedElement);
    if (recordedHrefs.length > 0) {
        checkedAttributes += 1;
        const recordedRelativeHrefs = Array.from(
            new Set(recordedHrefs.map(extractRelativeHref)),
        );
        if (
            matchesHrefExact(candidate, recordedHrefs) ||
            matchesHrefRelative(candidate, recordedRelativeHrefs)
        ) {
            matchedAttributes += 1;
        }
    }

    // 3. name check
    const recordedName = getRecordedField(recordedElement, 'name');
    if (recordedName !== '') {
        checkedAttributes += 1;
        if (matchesName(candidate, recordedName)) {
            matchedAttributes += 1;
        }
    }

    // 4a. aria-label check
    const recordedAriaLabel = (
        getTrimmedString(recordedElement?.attributes?.['aria-label']) ||
        getTrimmedString(recordedElement?.ariaLabel)
    ).toLowerCase();
    if (recordedAriaLabel !== '') {
        checkedAttributes += 1;
        const candidateAriaLabel = getTrimmedString(
            candidate.getAttribute('aria-label'),
        ).toLowerCase();
        if (candidateAriaLabel === recordedAriaLabel) {
            matchedAttributes += 1;
        }
    }

    // 4b. title check
    const recordedTitle = getRecordedField(
        recordedElement,
        'title',
    ).toLowerCase();
    if (recordedTitle !== '') {
        checkedAttributes += 1;
        const candidateTitle = getTrimmedString(
            candidate.getAttribute('title') ?? candidate.title,
        ).toLowerCase();
        if (candidateTitle === recordedTitle) {
            matchedAttributes += 1;
        }
    }

    // 4c. placeholder check
    const recordedPlaceholder = getRecordedField(
        recordedElement,
        'placeholder',
    ).toLowerCase();
    if (recordedPlaceholder !== '') {
        checkedAttributes += 1;
        const candidatePlaceholder = getTrimmedString(
            candidate.getAttribute('placeholder') ??
                ('placeholder' in candidate
                    ? (candidate as HTMLInputElement).placeholder
                    : ''),
        ).toLowerCase();
        if (candidatePlaceholder === recordedPlaceholder) {
            matchedAttributes += 1;
        }
    }

    // 4d. alt check (images / image inputs)
    const recordedAlt = getRecordedField(recordedElement, 'alt').toLowerCase();
    if (recordedAlt !== '') {
        checkedAttributes += 1;
        const candidateAlt = getTrimmedString(
            candidate.getAttribute('alt') ??
                ('alt' in candidate ? (candidate as HTMLImageElement).alt : ''),
        ).toLowerCase();
        if (candidateAlt === recordedAlt) {
            matchedAttributes += 1;
        }
    }

    // 4e. value check (strictly for submit/button/reset inputs, never user-entered values)
    if (
        candidate.nodeName.toLowerCase() === 'input' &&
        isButtonInputType(recordedElement, candidate)
    ) {
        const recordedValue = getRecordedField(
            recordedElement,
            'value',
        ).toLowerCase();
        if (recordedValue !== '') {
            checkedAttributes += 1;
            const candidateValue = getTrimmedString(
                candidate.getAttribute('value') ??
                    (candidate as HTMLInputElement).value,
            ).toLowerCase();
            if (candidateValue === recordedValue) {
                matchedAttributes += 1;
            }
        }
    }

    // 5. id check
    const recordedId = getRecordedField(recordedElement, 'id');
    if (recordedId !== '') {
        checkedAttributes += 1;
        const candidateId = getTrimmedString(
            candidate.id || candidate.getAttribute('id'),
        );
        if (candidateId === recordedId) {
            matchedAttributes += 1;
        }
    }

    return checkedAttributes > 0 && matchedAttributes === 0;
};
