# 0008. Match Playback Elements Strictly and Stop on Ambiguity

## Context

Playback matches recorded steps against live DOM elements across dynamic page heights, scrolled fixed headers, repeated sibling controls, cross-resolution viewports, and browser zoom. Scaling coordinates by scrollable document height (`screenSize.page.height`) warps Y coordinates whenever rows or sections load dynamically. Guessing the closest element when layout models disagree or when a target has been removed silently clicks the wrong control.

Stored recordings also have a long support window across extension stores and npm pins, and `Userclicknodes.clickedpath` is indexed as an Elasticsearch `@KeywordField` while `objectdata` is not indexed.

## Decision

1. **Resolution order in `src/util/playback/invokeNode.ts` and `src/util/node/searchNodes.ts`:**
   - **Tier 1 (Direct v2 locator):** Resolve `locator.semantic.testId`, then non-dynamic `locator.semantic.stableId`, then escaped structural `locator.cssPath` / `clickedpath`. Accept only a unique rendered match of the same tag that passes contradiction, `rowTextHash`, and fixed/sticky checks.
   - **Tier 2 (Discovery and exclusion):** Exclude UDA UI (`#udan-react-root`, `.uda_exclude`, active `[udaIgnoreClick]`) and `[inert]` subtrees unconditionally. For common tags, query with `CSS.escape()` AND class selectors before falling back to tag lookup (including retry when an AND query only hits non-matching elements). Prefer rendered candidates (`src/util/node/isRendered.ts`, never filtering on `opacity`), falling back to hidden candidates only when zero candidates are rendered.
   - **Tier 3 (Structural comparison):** Score candidates with `compareNodes` using balanced 0-child leaf scoring, recorded `childNodes` counts, merged case-insensitive ignore attributes, strict sequential numeric IDs, and `<SELECT>` child skips.
   - **Tier 4 (Narrowing and contradiction guard):** Apply successive non-emptying filters in `src/util/node/narrowCandidates.ts`: `label` (`meta.originalLabel` → `node.clickednodename` → `clickednodename`, with `.expand-button` guarded to recorded `.expand-button` elements), `href`, `name`, `aria-label`, `title`, `id`, v2 `rowTextHash`, and v2 `siblingIndex` (only when `siblingTotal` is unchanged). Reject candidates that contradict every recorded identifying attribute.
   - **Tier 5 (Spatial ranking under Option A):** Rank remaining multi-candidates via `src/util/node/rankByPosition.ts` (invoked by `processDistanceOfNodes`; `getDistance` stays exported as `@deprecated`). Never scale Y by `screenSize.page.height`. Compare fixed/sticky elements by viewport ratio. When page width or legacy 77% squeeze element width changes, require 3-layout consensus (left-anchored, centered, fluid) and an Option A runner-up margin (`winnerDist <= 0.5 * runnerUpDist`). When consensus or margin fails, return `null` and stop with `Playback Error`.
2. **Additive v2 payload and privacy rules (`src/util/recording/saveClickData.ts`, `src/util/node/nodeLocator.ts`, `src/services/StepEditingService.ts`):**
   - Store v2 metadata at root `objectData.locator` and `objectData.meta.originalLabel` (outside `objectData.node`) so older SDK releases never compare unknown keys inside `compareNodes`.
   - Keep `clickedpath` purely structural (`<= 1000` characters, zero visible text or PII).
   - Hash normalized ancestor context into `locator.context.rowTextHash` (SHA-256), omit it when `meta.isPersonal` is true, and strip it whenever `StepEditingService` marks a step personal.
   - Refusal logs emit only deciding filter names and numeric counts, never page text or attribute values.

## Alternatives Considered

| Alternative | Why it is rejected |
| --- | --- |
| Best-effort auto-click on ambiguous layout shifts (Option B) | Silently clicks the wrong sibling when rows shift or width changes across fixed, centered, and fluid layouts |
| Store v2 locator fields inside `objectData.node` | Breaks older live SDK versions running `compareNodes(compareNode.node, recordedNode.node)` |
| Store raw row or card text for disambiguation | Persists page PII inside stored recordings and risks leaking sensitive user data |

## Consequences

### Positive

- Dynamic page height changes and scrolled fixed headers match the exact target without coordinate distortion.
- Repeated table-row and card controls survive row insertions above them via privacy-safe `rowTextHash`.
- Removed targets and ambiguous cross-resolution layout shifts pause safely with `Playback Error` instead of clicking wrong controls.
- Existing legacy recordings and older pinned SDK versions remain backward-compatible without Server schema changes.

### Negative / Trade-offs

- Ambiguous legacy recordings replayed after large width changes stop with `Playback Error` and require re-recording to gain v2 locator context.
- `saveClickData` payloads include compact root `locator` metadata and a structural `clickedpath`.
