import type {
    RecordedObjectData,
    SerializedDomNode,
} from '../../models/RecordedObjectData';
import { getClickedInputLabels } from './getClickedInputLabels';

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
    }

    return current;
};
