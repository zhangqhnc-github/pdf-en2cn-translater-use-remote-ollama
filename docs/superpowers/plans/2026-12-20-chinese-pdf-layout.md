# Chinese PDF Layout Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans and test-driven-development. Execute these tasks in order.

**Goal:** Preserve the source PDF's visual layout while replacing extracted English text with complete Chinese translations.

**Architecture:** Extract positioned text blocks and their font/color metadata with PDF.js. Translate each block separately so output stays associated with its source region. Render source artwork without text to a bounded-resolution background, then place searchable Chinese text over it with pdf-lib; use labeled continuation pages for overflow.

**Spec:** The user's request to reproduce English PDF styling, plus the previously proposed original-layout approach with continuation pages. The subsequent request to implement authorizes this approach.

## Constraints and Decisions

- Preserve the existing selected-page translation, session cache, cancellation, download, and 25 MiB input limit.
- Retain page dimensions/orientation, images, backgrounds, and vector artwork visually.
- Background artwork is rasterized; the Chinese text remains PDF text. This is not a vector-identical or editable clone.
- Preserve approximate text positions, sizes, colors, and bold/italic emphasis using the bundled Chinese font, not unavailable original font glyphs.
- Shrink overflowing text only to a readable minimum of 8 points; append remaining text to labeled continuation pages rather than clipping or omitting it.
- Unsupported rotated/vertical text and text clipping effects receive explicit warnings and safe continuation output.
- Do not implement OCR or preserve active forms, annotations, digital signatures, or image-embedded English text.
- Keep the old reflow generator available for source records without layout metadata.
- Use no new dependencies. Publication requires a subsequent explicit user request; do not touch unrelated staged files.

## Task 1: Positioned Extraction and Block Translation

**Files:** `shared\contracts.js`, `src\pdf\extractPages.js`, new `src\pdf\extractLayout.js`, `src\pdf\chunkPages.js`, existing fixture and PDF tests.

- [x] Add synthetic styled/column fixtures and tests for source dimensions, text bounds, font size/color/emphasis, and distinct translation regions.
- [x] Run the new tests and observe missing layout/block metadata.
- [x] Add optional `layout` and `blocks` to `SourcePage` and optional `blockIndex` to `Chunk`.
- [x] Extract text metadata in viewport coordinates, group compatible nearby lines without crossing columns/cells, and bound available text regions against neighbors.
- [x] Chunk each block independently with the existing 2000-code-point bound and stable page/global-chunk IDs; preserve legacy chunking without blocks.
- [x] Verify extraction, Unicode chunking, and selected-page inference tests.

## Task 2: Original Background and Chinese Text Placement

**Files:** new `src\pdf\renderPageBackground.js`, new `src\pdf\createLayoutPdf.js`, `src\pdf\createChinesePdf.js`, PDF tests.

- [x] Add real rendering tests proving original text is removed while colored artwork survives.
- [x] Add output tests for source dimensions, positioned Chinese text, source colors/emphasis, and full overflow text with page ranges.
- [x] Run the tests and observe missing background/layout generation.
- [x] Use PDF.js's supported `operationsFilter` to suppress text painting without suppressing other artwork; disable active annotations and cancel rendering on abort.
- [x] Cap background rasterization at 1.5 scale and 4 million pixels; release canvases after encoding.
- [x] Place translations in their associated source blocks, using measured wrapping and font-size fitting down to 8 points.
- [x] Add complete remaining translations on source-sized continuation pages with page labels; never cut characters or lose a chunk.
- [x] Keep strict translation completeness checks and the existing generator as a legacy fallback.
- [x] Verify actual reopened PDF text and rendered pixels, not just metadata.

## Task 3: Integration, Documentation, and Final Verification

**Files:** `src\translation\useTranslationJob.js`, UI/footer copy, README, lifecycle/Edge tests.

- [x] Pass the original PDF document into generation; use an injectable canvas factory only at the existing test boundary for Node/jsdom tests.
- [x] Adapt tests whose inference counts intentionally change from page-wide to per-block requests; retain page-targeting assertions.
- [x] Verify cancellation, model/file changes, cached block reuse, sparse completed-page export, and continuation navigation.
- [x] Add an Edge styled-source case proving retained page size/artwork and searchable translated text in the downloaded file.
- [x] Replace plain-reflow UX claims with accurate layout-preservation and overflow limitations.
- [x] Run all Vitest tests, typecheck, lint, build, Edge tests, and diff whitespace checks.
- [x] Obtain one fresh-context final review; fix important findings with failing regression tests before finishing.

## Review Focus

1. Text must not remain visibly duplicated in the artwork background.
2. Columns/table cells must not exchange translations or overlap neighboring text.
3. Overflow must preserve every translated character and source/output navigation.
4. Large pages must not allocate unbounded background canvases.
5. Cancellation/replacement must not publish or cache obsolete layout output.

## Execution Record

Implemented on `chinese-pdf-layout`, with changes initially left uncommitted.
The subsequent explicit user request authorizes committing the layout changes
as `chinese pdf layout` and publishing them to `main`.
One independent review identified three important issues, all reproduced with
failing regressions and fixed: merged ruled cells, narrow-region fitting errors,
and clipped page-top Chinese glyphs. `src\pdf\extractRulings.js` now provides
transformed stroked cell boundaries. Font metrics bound placement; an oversized
fitting candidate now shrinks or continues rather than aborting a valid page.
Tiny pages unable to hold readable continuation text report a `LAYOUT` error.

Final verification: `npm test -- --run` (64 passed), `npm run typecheck`,
`npm run lint`, `npm run build`, `npm run test:e2e` (8 Edge tests passed), and
`git diff --check` all exited 0. An earlier concurrent suite run timed out in
the selected-page lifecycle test; the full sequential run passed without
changing timeouts. No deferred minor review findings.
