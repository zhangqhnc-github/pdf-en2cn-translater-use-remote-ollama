# Large PDFs and Click-to-Translate Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow PDFs containing more than 100 pages and translate only the selected English page when the user clicks Translate.

**Architecture:** Keep the existing React, PDF.js, and local Ollama workflow. Remove the source page-count restriction, retain sequential text extraction, and scope inference to the selected page. Cache successful chunks within the current document/model session and regenerate a combined Chinese PDF containing only fully translated pages, in source-page order.

**Tech Stack:** JavaScript ES modules with JSDoc, React 19, Vite 7, PDF.js, pdf-lib, fontkit, Node.js, Express, Vitest, React Testing Library, and Playwright with Microsoft Edge.

**Spec:** The feature specification embedded below. This plan supersedes the 100-source-page limit and whole-document translation decisions in `2026-12-19-pdf-translator.md`; unrelated requirements remain unchanged.

## Global Constraints

- Node.js minimum: 22.13.0, matching the current package manifest.
- Input size limit remains 25 MiB = 26,214,400 bytes.
- No application-defined source page-count limit; browser memory still imposes practical limits.
- Preserve local-only inference, existing loopback server policy, and bundled worker/font assets.
- No new dependencies, automatic model installation, OCR engine, or document persistence.
- Preserve the 2,000-Unicode-code-point chunk limit and one inference request at a time.
- Keep existing transient retry, timeout, cancellation, and stale-result protection.
- Preserve real Chinese PDF download, source-page mappings, and continuation pages.
- Use Windows-style filesystem paths in PowerShell commands.
- Do not modify unrelated staged files or commit changes unless separately requested.

## Review Focus

1. A page after page 100 must be selectable and translated without translating earlier pages; Tasks 1 and 5.
2. Untranslated or OCR-only pages must never show another source page's Chinese text; Tasks 2 and 4.
3. Cancellation or file/model replacement must suppress late inference and PDF-generation results; Tasks 2 and 3.
4. Failed or partially translated pages must not enter the downloadable PDF; Task 3.
5. Out-of-order selection, blank pages, and continuation pages must retain correct source/output mapping; Tasks 3 and 5.

---

## Feature Specification

### Requested behavior

1. Open a PDF containing more than 100 pages.
2. Navigate to any English page with the existing page controls.
3. Click the existing **Translate** button to translate that page only.
4. Read its Chinese translation in the right pane.
5. Repeat for other pages without automatically translating the whole document.

### Proposed decisions

These are implementation recommendations, not separately confirmed user preferences:

| Area | Decision | Reason |
| --- | --- | --- |
| Large documents | Remove the page-count cap, not merely increase it to another arbitrary value. | Directly addresses documents larger than 100 pages. |
| Loading | Retain sequential extraction and page cleanup during upload. | Reuses the existing classification and progress workflow without an unrelated lazy-loading redesign. |
| Translation target | Capture the selected source page at button-click time. | Navigation during inference must not change the request's target. |
| Export | Include all fully translated pages from this document/model session, ordered by source page. | Keeps earlier work useful without translating unrequested pages. |
| Missing translation | Show an empty Chinese pane with an instruction to click Translate. | Prevents misleading source/translation pairings. |
| Repeated click | Reuse cached successful chunks for the same page and model. | Avoids unnecessary inference. |
| OCR | Block only the selected unsupported page, not all other pages. | Mixed documents remain usable without adding OCR. |
| Blank pages | Add a labeled blank Chinese output page without inference. | Preserves the existing blank-page behavior. |
| Failed page job | Clear the current generated output at job start; retain successful session chunks and completed-page eligibility for Retry. | Matches the existing invalidation lifecycle; never expose a half-generated PDF. |

### Approaches considered

- **Raise the cap and retain whole-document translation:** smallest edit, but does not satisfy click-to-translate each page.
- **Remove the cap and translate only the selected page:** recommended; reuses the existing loader, chunk runner, PDF generator, and navigation.
- **Lazy extraction plus virtualized translation/output storage:** could reduce startup work for very large documents, but introduces a broader lifecycle and storage redesign. Defer unless measured loading performance requires it.

### Non-goals and anti-goals

- Do not add Translate All, automatic next-page translation, cloud inference, OCR, or layout-preserving output.
- Do not promise unlimited memory or remove the file-size protection.
- Never include unfinished pages, silently reuse another model's translations, or display a translation under the wrong source-page label.

### Acceptance example

```text
Open 120-page English PDF
Select English page 120 -> Click Translate
  Only page 120 is sent to Ollama.
  Chinese PDF contains source page 120.
Select English page 1
  Chinese pane is empty until Translate is clicked.
Click Translate
  Only page 1 is sent to Ollama.
  Download contains source pages 1 and 120, in that order.
Return to page 120
  Its Chinese translation is displayed without new inference.
```

## Starting State and Scope

Draft implementation and regression-test edits already exist in the worktree from the preceding request. Verification was interrupted; they are **not accepted or verified implementation**. Execution must inspect and integrate these drafts rather than assume a clean baseline or overwrite unrelated changes.

The separately staged `docs\implment prompts.txt` is outside this plan's scope. This planning request creates only this new Markdown file; it does not resume implementation or create commits.

## File Structure

All paths are relative to `C:\temp\pdf-en2cn-translater`.

| File | Responsibility/change |
| --- | --- |
| `shared\contracts.js` | Remove obsolete `MAX_PAGES`; preserve other shared limits and records. |
| `src\pdf\loadPdf.js` | Remove source page-count rejection; retain size, password, corruption, and cancellation checks. |
| `src\pdf\extractPages.js` | Preserve sequential extraction and cleanup; no redesign required. |
| `src\translation\useTranslationJob.js` | Selected-page jobs, completed-page tracking, session invalidation, and page-specific errors. |
| `src\translation\runJob.js` | Existing sequential inference and chunk retry; normally unchanged. |
| `src\pdf\createChinesePdf.js` | Existing strict PDF generation over a supplied subset of completed pages; normally unchanged. |
| `src\App.jsx` | Per-page button eligibility and correctly matched Chinese preview. |
| `src\components\PdfPane.jsx` | Remove 100-page copy; explain click-to-translate empty state. |
| `src\components\StatusBar.jsx` | Current-page readiness and completed-source-page count. |
| `tests\fixtures\createFixtures.js` | Synthetic large/mixed PDFs usable in Node and jsdom tests. |
| `tests\pdf\extraction.test.js` | Real input PDF larger than 100 pages plus existing rejection cases. |
| `tests\translation\lifecycle.test.jsx` | Selected-page targeting, accumulated output, caching, and lifecycle isolation. |
| `tests\ui\App.test.jsx` | Existing UI regression checks. |
| `tests\e2e\translator.spec.js` | Edge workflow proving high-page-number selection, preview, and download. |
| `README.md` | Updated usage, partial export semantics, and practical limits. |

## Interfaces and State Contract

- Keep `loadPdf(bytes: Uint8Array, { signal?, sourceLimits? }): Promise<PDFDocumentProxy>`. `sourceLimits` continues to distinguish source/output size validation; it no longer imposes a page-count limit.
- Keep `extractPages(document, { signal?, onProgress? }): Promise<SourcePage[]>`.
- Keep public hook methods: `loadFile(file)`, `selectModel(model)`, `translate()`, `cancel()`, `retry()`, `selectSourcePage(number)`, and `selectOutputPage(number)`.
- `translate(): Promise<void>` reads and captures `state.sourcePage` before asynchronous work; ignore calls during loading, translating, or generating.
- Keep `Chunk.id` as `<sourcePage>:<zeroBasedChunkIndex>`. Do not renumber the selected page to 1.
- The API still receives `{ model, text }`; page identity stays in client-side chunk records.
- Keep the existing translation cache `Map<string, Translation>`; add a session-scoped `Set<number>` of fully translated source pages.
- Clear both collections on file/model replacement and unmount. Retain them for cancellation and same-session Retry.
- `OutputPdf.pageRanges` contains only exported source-page keys. Output page numbers are 1-based and may differ from source page numbers.
- Keep `createChinesePdf({ pages, translations, fontBytes, signal?, onProgress? }): Promise<OutputPdf>`; supply only completed pages and their translations.
- Bind the Chinese pane to `outputDocument` only when `output.pageRanges[state.sourcePage]` exists.

## Implementation Tasks

### Task 1: Accept Source PDFs Larger Than 100 Pages

**Files:** `shared\contracts.js`, `src\pdf\loadPdf.js`, `tests\pdf\extraction.test.js`.

**Interfaces:** Produces the existing `PDFDocumentProxy` and extracted `SourcePage[]`, including source pages beyond 100; no interface changes.

- [x] **Step 1: Write or inspect the regression test.** Generate a 120-page text PDF with `makePdf({ pageCount: 120 })`. Load it using default source validation, assert `document.numPages === 120`, extract 120 records, and assert the final record contains `Source page 120`. Dispose the document in `finally`.
- [x] **Step 2: Verify the test detects the old behavior.** Run `npm test -- --run tests\pdf\extraction.test.js`. An unmodified baseline must fail with `PAGE_LIMIT`; existing draft edits may already pass, so use the recorded baseline failure or temporarily reintroduce only the old guard to prove detection, then remove it.
- [x] **Step 3: Remove only the page-count restriction.** Delete the obsolete constant/import/guard. Retain `MAX_FILE_BYTES`, unprotected-copy guidance, corrupt-file errors, worker configuration, and abort cleanup.
- [x] **Step 4: Verify preserved protections.** The same test file must still reject 26,214,401-byte input with `FILE_SIZE`, invalid bytes with `INVALID_PDF`, protected input with `PASSWORD_REQUIRED`, and pre-aborted loading with `AbortError`.
- [x] **Step 5: Run the targeted tests.** Use the command from Step 2; all extraction/loading tests must pass.

### Task 2: Scope Translation and OCR Validation to the Selected Page

**Files:** `src\translation\useTranslationJob.js`, `tests\translation\lifecycle.test.jsx`, `tests\fixtures\createFixtures.js`.

**Consumes:** Task 1's loader; existing `chunkPages(pages)` and `runJob({ chunks, model, cachedTranslations, signal, onProgress, onChunk })`.

**Produces:** Per-page `translate()` behavior with stable source-page chunk IDs and selected-page OCR errors.

- [x] **Step 1: Add a real hook regression test.** Load a three-page text fixture, select page 3, and call `translate()`. Stub only external fetch operations: return the real bundled font and deterministic Chinese inference text. Identify requested source pages from the English text in the `{ model, text }` body; assert requests contain page 3 only and `output.pageRanges` has only key 3.
- [x] **Step 2: Add mixed-page coverage.** Load `makePdf({ mode: 'mixed', pageCount: 3 })`. Page 1 must be ready and translatable despite page 3 requiring OCR. Selecting/translating page 3 must produce `OCR_REQUIRED`; page 2 must still export as a blank page without an inference request. Use base64 PNG input in fixtures to avoid Buffer realm issues under jsdom.
- [x] **Step 3: Run the tests before implementation.** Run `npm test -- --run tests\translation\lifecycle.test.jsx`; the old whole-document behavior must send pages 1, 2, and 3, and the old global OCR validation must reject the mixed document.
- [x] **Step 4: Implement selected-page jobs.** Capture the source state and page number, reject concurrent job starts, select that one `SourcePage`, and pass only its chunks to `runJob`. Validate only the selected page during upload readiness, model selection, and idle navigation. Do not change request payloads or inference policy.
- [x] **Step 5: Verify navigation during inference.** Start a deferred page-1 request, navigate to page 2, then finish it. Only page 1 may become eligible for output; page 2 must remain untranslated. Navigation must not reset the active job's status or retarget inference.
- [x] **Step 6: Run the lifecycle test file.** All selected-page and existing replacement/cancellation/model-discovery tests must pass.

### Task 3: Accumulate Completed Pages Without Exporting Partial Work

**Files:** `src\translation\useTranslationJob.js`, `tests\translation\lifecycle.test.jsx`.

**Consumes:** Task 2's page-scoped runner; existing `Translation`, `SourcePage`, and `OutputPdf` records.

**Produces:** A combined valid output PDF with exact source-page ranges; reusable same-session chunks and isolated document/model sessions.

- [x] **Step 1: Test out-of-order translation and cache reuse.** Translate page 3, then page 1. Assert inferred page order `[3, 1]` and literal ranges `{ 1: { first: 1, last: 1 }, 3: { first: 2, last: 2 } }` for short translations. Select page 3 and assert `outputPage === 2`; translate it again and assert no additional inference.
- [x] **Step 2: Test failure after partial success.** Use a selected page containing multiple chunks. Finish its first chunk, fail the second permanently, and assert that page is absent from any export. Retry in the same session, reuse the successful first chunk, and include the page only after all chunks succeed.
- [x] **Step 3: Test isolation and late results.** Changing the model or file clears download, cached chunks, and completed-page membership. A delayed response after Cancel/replacement must never publish output. Preserve the existing pending-upload/model-discovery test.
- [x] **Step 4: Run the lifecycle tests and inspect the expected failures.** Use `npm test -- --run tests\translation\lifecycle.test.jsx`.
- [x] **Step 5: Implement completion tracking.** Add the captured source page to the completed-page set only after its runner succeeds and cancellation checks pass. Select completed pages from the original ascending `pages` array and filter cached translations to those pages. Supply this subset to the existing strict generator.
- [x] **Step 6: Preserve retry and disposal semantics.** Clear both session collections for file/model invalidation; retain them for Retry/Cancel. Clear generated output at job start, suppress stale generation with job IDs and abort checks, and dispose abandoned PDF.js documents.
- [x] **Step 7: Verify generated bytes, not just metadata.** Independently reopen output with PDF.js and confirm headers identify source pages 1 then 3, with no page-2 content. Run `npm test -- --run tests\translation\lifecycle.test.jsx tests\pdf\output.test.js`.

### Task 4: Make the UI Unambiguously Page-Oriented

**Files:** `src\App.jsx`, `src\components\PdfPane.jsx`, `src\components\StatusBar.jsx`, `tests\e2e\translator.spec.js`, `README.md`.

**Consumes:** Task 3's `output.pageRanges`, selected source page, and per-page lifecycle state.

**Produces:** Correctly paired panes, per-page button eligibility, truthful progress/download copy, and updated usage.

- [x] **Step 1: Add an Edge regression case.** Translate page 1 of a three-page PDF, navigate to page 2, and assert the Chinese pane has no rendered canvas and instructs the user to click Translate. The button must remain enabled for page 2. Return to page 1 and assert its Chinese preview reappears.
- [x] **Step 2: Test OCR navigation.** In a mixed document, selecting its OCR-only page disables Translate and shows an OCR message. Returning to a text page enables Translate without reopening the file or changing the model.
- [x] **Step 3: Verify the tests catch mismatched output.** Run `npm run build` followed by `npm run test:e2e -- --grep "page-oriented"` after naming these new cases with that phrase.
- [x] **Step 4: Implement rendering and button guards.** Keep the visible label Translate for compatibility; add a title identifying its source-page target. Check only the current page for OCR. Hide the Chinese document when the selected source page has no exported range.
- [x] **Step 5: Update status and empty states.** Ready copy identifies the selected page. Completion copy counts exported source pages, not continuation output pages. Remove all active UI claims of a 100-page limit and explain manual per-page translation.
- [x] **Step 6: Update README usage and limits.** Explain combined partial export, source-order collection, cached repeated clicks, selected-page OCR restrictions, the retained 25 MiB limit, and practical browser-memory constraints.
- [x] **Step 7: Run UI and focused Edge checks.** Run `npm test -- --run tests\ui\App.test.jsx tests\ui\PdfPane.test.jsx`, then rebuild and rerun the page-oriented Edge cases.

### Task 5: Verify the Complete Large-Document Workflow

**Files:** `tests\e2e\translator.spec.js`; adjust existing test fixtures only where required.

**Consumes:** Tasks 1-4; existing dedicated fake-Ollama Edge test servers.

**Produces:** Evidence of working high-page-number input, page-scoped inference, navigation, valid download, and preserved existing workflows.

- [x] **Step 1: Add a 120-page Edge test.** Upload a synthetic text PDF, select English page 120, click Translate, and observe `/api/translate` request bodies. Assert they reference page 120 only. Wait for a rendered Chinese canvas and an enabled download.
- [x] **Step 2: Verify accumulated download.** Select page 1, confirm the untranslated empty state, translate it, and download. Reopen downloaded bytes with PDF.js; short fake translations must yield two pages whose headers identify source pages 1 and 120. The suggested filename remains `<original>.zh-CN.pdf`.
- [x] **Step 3: Verify continuation mapping.** Preserve the existing LONG-translation test: moving to Chinese output page 2 must keep the corresponding English source page selected. Source-page selection must jump to that source's first continuation page.
- [x] **Step 4: Run the complete checks in PowerShell.** Each command must exit successfully; do not treat a later successful command as evidence that an earlier one passed.

```powershell
npm test -- --run
npm run typecheck
npm run lint
npm run build
npm run test:e2e
git --no-pager diff --check
```

- [x] **Step 5: Inspect scope.** Use `git --no-pager status --short` and `git --no-pager diff --stat`. Verify no generated fixtures, temporary documents, new dependencies, or unrelated staged-file edits were introduced.
- [x] **Step 6: Report evidence accurately.** Record passing test counts and large-PDF/browser outcomes. Fake Ollama proves request scope and application behavior, not real translation quality. A real-model smoke check is optional and requires an available locally configured model; never claim it ran if it did not.

## Dependency Order and Completion Criteria

Implement Tasks 1 -> 2 -> 3 -> 4 -> 5 in order; this is one connected lifecycle, not independent subsystems needing parallel implementations.

The feature is complete only when a real synthetic PDF larger than 100 pages loads, each click sends only the captured page's text, completed translations survive same-session navigation, downloads exclude unfinished pages, and all required automated checks pass.

For the original **planning-only request**, completion meant this file existed and had been self-reviewed. Implementation was subsequently requested and the tasks below have now been executed.

## Execution Record

- Implemented on branch `large-pdf-page-translation`; changes remain uncommitted as required.
- All five tasks completed. Regression tests proved the original page-count rejection, whole-document inference, global OCR restriction, mismatched preview, and stale navigation status.
- Verification: 53 Vitest tests and 7 Microsoft Edge tests passed; type checking, linting, production build, and diff whitespace checks passed.
- A fresh-context final review reported no Critical, Important, or Minor findings.
- Source/output page labels use Helvetica because independently reopening sparse exports exposed ambiguous numeric mapping in the CJK font. Chinese body text still uses the bundled CJK font.
- Browser tests use fake local Ollama; real-model accuracy and hardware memory ceilings were not validated.
