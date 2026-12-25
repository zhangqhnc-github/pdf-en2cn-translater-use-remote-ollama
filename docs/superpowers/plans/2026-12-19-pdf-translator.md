# English-to-Chinese PDF Translator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local React JavaScript application for Edge that previews an English PDF on the left, translates through local Ollama, previews a real Chinese PDF on the right, and downloads that PDF.

**Architecture:** React and PDF.js own document loading, extraction, and both previews. A loopback-only Node.js service validates and proxies translation requests to local Ollama. pdf-lib and fontkit generate reflowed Chinese output using a bundled CJK font.

**Tech Stack:** React, JavaScript ES modules with JSDoc, Vite, Node.js, Express, pdfjs-dist, pdf-lib, @pdf-lib/fontkit, Vitest, React Testing Library, Supertest, Playwright, ESLint.

**Spec:** `analysis.md`, at the workspace root. Read both documents before execution.

## Global Constraints

- Browser: Microsoft Edge desktop; this is a local website, not an Edge extension.
- Interface: English PDF on the left; generated Chinese PDF on the right.
- Implementation: React with JavaScript, using Vite.
- Translation: Local Ollama inference; no cloud translation service.
- PDF input: Text-based PDFs initially; explicitly report scanned/image-only pages as needing OCR.
- PDF output: A real downloadable PDF with embedded Chinese font, not an HTML-only translation.
- Layout fidelity: Readable translated text with source-page mapping; not pixel-identical reconstruction.
- Persistence: In-memory processing by default; no automatic document storage.
- Bind the application server to loopback, not `0.0.0.0`.
- Keep document contents out of application logs and browser storage.
- Generate the PDF only when all required chunks have succeeded.
- Build all scripts, PDF.js worker assets, and font assets into the application; do not depend on runtime CDNs.

## Review Focus

1. Password-protected PDFs must produce an actionable unsupported-file message without hanging or erasing an already usable preview; pin this in Task 3.
2. Multi-column text can extract in the wrong order; test a two-column fixture in Task 3 and disclose remaining layout limitations.
3. Instructions embedded in a PDF must remain translation input, never become proxy configuration or tool commands; test request construction in Task 2.
4. Rapid file/model changes must not publish stale progress, translations, previews, or downloads; pin this in Task 6.
5. Unsupported Chinese glyphs and unusually long identifiers must fail explicitly or wrap safely, never generate blank glyphs or infinite pagination; pin this in Task 5.

---

## Analysis Review and Planning Decisions

`analysis.md` covers the product shape and major risks well, but it is not yet an executable specification: it leaves concrete module interfaces, server limits, font assets, job state, and test fixtures unspecified. This plan supplies those details.

The analysis remains a proposed design. Requesting this plan is not treated as approval to create application code. The following are **planning choices**, not claims of confirmed user preferences:

| Decision | Planned value and reason |
| --- | --- |
| Architecture | Recommended approach B: React + local Node.js backend. |
| Chinese variant | Simplified Chinese; no variant selector in the initial release. |
| Runtime | Node.js 22.12 or newer supported LTS; resolve compatible package releases and commit the resulting lockfile during implementation. |
| Development | Vite at `http://127.0.0.1:5173`, API at `http://127.0.0.1:3001`; Vite proxies `/api`. Use strict ports. |
| Production | Node serves the built frontend and API at `http://127.0.0.1:3001`. No hosted remote frontend. |
| Ollama | Fixed upstream `http://127.0.0.1:11434`; no user-provided URL. |
| File limits | 25 MiB = 26,214,400 bytes; maximum 100 source pages. |
| API limits | 64 KiB JSON body; 2,000 Unicode code points per chunk; one active translation request per server process. |
| Inference | `stream: false`, temperature 0, proposed `num_ctx: 8192`, `num_predict: 4096`; reject unsupported or truncated responses. Character limits are not token guarantees. |
| Timeouts | 10 seconds for model discovery; 180 seconds per translation attempt. |
| Retry | At most two attempts per chunk; retry transient network/502/503/504 failures once after one second. Never retry validation or truncation automatically. |
| PDF output | A4 portrait, 36-point margins, 12-point body font, 18-point line height; continuation pages retain source-page identity. |
| Unsupported pages | Any nonblank page without usable text blocks full translation/export with an OCR message. Truly blank pages receive a labeled blank output page. |
| Protected PDFs | Reject password-protected input explicitly in v1 rather than add password storage or a password-entry workflow. |
| Navigation | Link source page to its translated page range; independent zoom and scrolling. |

Two implementation checks cannot be settled by document analysis alone:

- **Font:** select a static, redistributable CJK font, retain its license, and prove it embeds and reopens correctly before UI integration. A font name alone is not sufficient evidence.
- **Local inference:** installed-model discovery alone does not prove Ollama will avoid cloud inference. Verify the installed Ollama version's documented cloud-disable configuration and model metadata before the real-model test. Reject cloud indicators and document any inability to verify offline operation; do not claim local-only success in that case.

## File Structure

All paths below are relative to `C:\temp\pdf-en2cn-translater`.

```text
package.json                         Scripts and dependency manifest
package-lock.json                    Reproducible installed dependency graph
index.html                           Vite entry page
vite.config.js                       React plugin, strict loopback host, API proxy
vitest.config.js                     Node defaults, browser-component environment
eslint.config.js                     JavaScript/React checks
playwright.config.js                 Edge project and bounded local test servers
.gitignore                           node_modules, dist, test artifacts; no document files
shared\contracts.js                  JSDoc records and shared limit constants
server\app.js                        Express app factory, routes, static serving
server\index.js                      Loopback listener and process shutdown
server\requestPolicy.js              Host/origin/body validation
server\ollama.js                     Discovery, local-model validation, chat adapter
src\main.jsx                         React entry
src\App.jsx                          Toolbar and two-pane composition
src\styles.css                       Desktop split view and narrow stacked layout
src\components\PdfPane.jsx           PDF.js canvas rendering and page controls
src\components\StatusBar.jsx         Accessible progress/errors
src\pdf\loadPdf.js                   Local worker setup and document validation
src\pdf\extractPages.js              Reading order, paragraph extraction, page classification
src\pdf\chunkPages.js                Bounded Unicode-safe chunks and stable identifiers
src\pdf\layoutText.js                Font-measured wrapping and pagination
src\pdf\createChinesePdf.js          Embedded font, PDF bytes, source-page ranges
src\translation\client.js            Same-origin models/translation requests
src\translation\runJob.js            Sequential chunks, retry, cancellation, cached successes
src\translation\useTranslationJob.js React lifecycle and stale-result protection
public\fonts\NotoSansSC-Regular.ttf   Verified static font or documented equivalent
public\fonts\OFL.txt                 License corresponding to the shipped font
tests\setup.js                       DOM test setup
tests\fixtures\createFixtures.js     Generates small synthetic PDFs, without third-party documents
tests\server\requestPolicy.test.js
tests\server\ollama.test.js
tests\pdf\extraction.test.js
tests\pdf\chunks.test.js
tests\pdf\layout.test.js
tests\pdf\output.test.js
tests\translation\job.test.js
tests\translation\client.test.js
tests\ui\App.test.jsx
tests\ui\PdfPane.test.jsx
tests\e2e\translator.spec.js
tests\e2e\fakeOllama.js              Loopback-only deterministic upstream for browser tests
README.md                            Setup, limitations, commands, real-Ollama checklist
```

Do not split this into independent frontend/backend projects: they jointly deliver one local workflow. Use clear module seams and the dependency graph below.

## Shared Contracts

Define these records with JSDoc in `shared\contracts.js`; JavaScript remains the implementation language.

| Record | Fields |
| --- | --- |
| `SourcePage` | `sourcePage: number` (1-based), `kind: 'text' \| 'blank' \| 'needs-ocr'`, `paragraphs: string[]`, `warnings: string[]` |
| `Chunk` | `id: string`, `sourcePage: number`, `index: number` (0-based within page), `text: string` |
| `Translation` | `id: string`, `sourcePage: number`, `index: number`, `text: string` |
| `Model` | `name: string`; only models that pass the server's local-model policy |
| `Progress` | `phase: 'extracting' \| 'translating' \| 'generating'`, `sourcePage: number \| null`, `completedChunks: number`, `totalChunks: number` |
| `OutputPdf` | `bytes: Uint8Array`, `pageRanges: Record<number, {first: number, last: number}>` (output pages are 1-based) |
| `ApiError` | `{error: {code: string, message: string, retryable: boolean}}`; never echoes document text |

`POST /api/translate` accepts exactly `{model: string, text: string}` and returns `{text: string}`. Chunk identity stays in the client, not in model-generated content. `GET /api/models` returns `{models: Model[]}`.

`loadPdf` returns a PDF.js document proxy. Keep a stable master byte buffer and pass copies into worker-owned operations so transferred buffers do not break later rendering.

## Execution and Test Discipline

Each task follows red-green tests, targeted validation, then a checkpoint. Scaffolding inside Task 1 is prerequisite tooling, not a behavior to invent a failing test for.

Commands below are future implementation commands, not checks already run. Run them from the workspace in PowerShell. Install dependencies only after creating/changing the manifest or encountering a missing-tool failure.

The workspace is **not a Git repository**. Do not initialize Git or commit without authorization. Where a task says checkpoint, review the named files; if working in an authorized repository, commit only that task's files and include the required Copilot co-author trailer.

## Task 1: Establish a Runnable Local Shell

**Depends on:** none.

**Files:** Create the manifests/configuration, `shared\contracts.js`, `server\app.js`, `server\index.js`, `src\main.jsx`, `src\App.jsx`, `src\styles.css`, `tests\setup.js`, and `tests\ui\App.test.jsx`.

**Interfaces:**
- Produces `createApp({ollama, allowedOrigins, serveDist}): Express`, with the adapter injectable for tests.
- Produces shared records/constants, `App(): ReactElement`, and scripts `dev`, `build`, `start`, `lint`, `test`, `test:e2e`.
- `npm run dev` runs Vite and Node together; `npm start` serves `dist` and the API.

- [ ] Create the package manifest, compatible dependencies, lockfile, and configurations. Use `concurrently` only for bounded multi-process startup; keep the API host fixed to loopback.
- [ ] Write `shows two labeled panes before a document is loaded`: assert accessible headings `English PDF` and `Chinese PDF`, an `Open PDF` input, and disabled `Translate`/`Download Chinese PDF` buttons.

```js
render(<App />);
expect(screen.getByRole('heading', { name: 'English PDF' })).toBeVisible();
expect(screen.getByRole('heading', { name: 'Chinese PDF' })).toBeVisible();
expect(screen.getByRole('button', { name: 'Translate' })).toBeDisabled();
expect(screen.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
```

- [ ] Run `npm test -- --run tests\ui\App.test.jsx`; expect the behavior test to fail before the shell exists.
- [ ] Implement the minimal accessible shell and both startup modes. Set Vite's host, allowed hosts, strict port, and proxy explicitly; do not allow arbitrary hosts.
- [ ] Run the targeted test, `npm run lint`, and `npm run build`; expect passing tests and zero command failures.
- [ ] Start each mode, verify the loopback URL responds and the process is running, then stop only its owned process. Checkpoint the task's files.

## Task 2: Implement the Safe Local Ollama Boundary

**Depends on:** Task 1.

**Files:** Create `server\requestPolicy.js`, `server\ollama.js`, `tests\server\requestPolicy.test.js`, `tests\server\ollama.test.js`; modify `server\app.js`.

**Interfaces:**
- Produces `createOllamaAdapter({fetchImpl, baseUrl}): {listModels({signal}): Promise<Model[]>, translate({model, text, signal}): Promise<string>}`. Production `baseUrl` is fixed; test injection is not exposed over HTTP.
- Routes use `ApiError`; validation returns 400, forbidden host/origin 403, oversize 413, busy 429, upstream failures 502/503, timeout 504.
- No-Origin requests are allowed only for read-only routes with a valid Host. Translation requires an exact approved Origin and JSON content type.

- [ ] Write tests for valid discovery/translation, invalid hosts/origins, missing translation Origin, non-JSON bodies, unknown fields/URL injection, unknown/cloud models, text over 2,000 code points, bodies over 64 KiB, and two overlapping requests.
- [ ] Write `document instructions remain user content`: capture upstream JSON and assert a fixed system translation instruction, unchanged document text in the user message, no tools, `stream === false`, and no document-derived URL/options.
- [ ] Write tests that empty content, malformed JSON, `done !== true`, and truncation (`done_reason === 'length'`) produce explicit errors; abort/timeout releases the concurrency slot and aborts upstream work.

Using Supertest, an injected successful local-model adapter, and allowed origin `http://127.0.0.1:5173`:

```js
const response = await request(app)
  .post('/api/translate')
  .set('Host', '127.0.0.1:3001')
  .set('Origin', 'https://untrusted.example')
  .send({ model: 'fixture-local', text: 'Hello' });
expect(response.status).toBe(403);
expect(adapter.translate).not.toHaveBeenCalled();
```

- [ ] Run `npm test -- --run tests\server`; expect failure for missing routes/adapter behavior.
- [ ] Implement host/origin validation before API handling, limited JSON parsing, cached validated model discovery, single-request admission, timeout composition, and abort propagation on request abort or response close before completion. Do not abort merely because a request body finished reading.
- [ ] Implement upstream `/api/tags` and required model-metadata checks. Reject known cloud markers; never invoke an unvalidated model. Translate with bounded options and no hidden automatic downloads.
- [ ] Run `npm test -- --run tests\server` and `npm run lint`; expect all tests passing. Checkpoint the task's files.

## Task 3: Load PDFs and Extract Source Pages

**Depends on:** Task 1.

**Files:** Create `src\pdf\loadPdf.js`, `src\pdf\extractPages.js`, `tests\fixtures\createFixtures.js`, `tests\pdf\extraction.test.js`.

**Interfaces:**
- Produces `loadPdf(bytes: Uint8Array, {signal}): Promise<PDFDocumentProxy>`.
- Produces `extractPages(document: PDFDocumentProxy, {signal, onProgress}): Promise<SourcePage[]>`.
- Produces `disposePdf(document: PDFDocumentProxy): Promise<void>`.

- [ ] Generate original fixtures for a text page, blank page, image-only page, mixed document, two-column page, and over-100-page PDF. Use a small explicitly sourced/licensed encrypted fixture if the generator cannot create encryption; never use a private document.
- [ ] Write tests for the 26,214,400-byte boundary, 100/101 pages, corrupt input, password-required rejection, text paragraphs, blank/image classification, cancellation, and disposal.
- [ ] Write the two-column fixture assertion for column-major text ordering. Also assert that unsupported complex layouts produce a visible warning rather than a fidelity claim.

Using a generated document with text, blank, and image-only pages in that order:

```js
const pages = await extractPages(document, { signal, onProgress });
expect(pages.map(page => page.kind)).toEqual(['text', 'blank', 'needs-ocr']);
expect(pages.map(page => page.sourcePage)).toEqual([1, 2, 3]);
expect(pages[0].paragraphs.join('\n')).toContain('Invoice total: 123.45 USD');
```

- [ ] Run `npm test -- --run tests\pdf\extraction.test.js`; expect failure before implementation.
- [ ] Configure a bundled PDF.js worker through Vite. Validate bytes before loading and page count immediately after loading; destroy rejected documents.
- [ ] Implement coordinate-based line grouping and paragraph/column ordering with bounded heuristics. Use PDF drawing/image evidence alongside text extraction to distinguish a blank page from a page needing OCR; decorative vector content without usable text must not silently become a blank translation.
- [ ] Run the targeted test and `npm run build`; expect passing assertions and locally emitted worker assets. Checkpoint the task's files.

## Task 4: Chunk Text and Build the Translation Client

**Depends on:** Tasks 2 and 3.

**Files:** Create `src\pdf\chunkPages.js`, `src\translation\client.js`, `tests\pdf\chunks.test.js`; extend `tests\server\ollama.test.js` only if a contract mismatch is discovered.

**Interfaces:**
- Produces `chunkPages(pages: SourcePage[], {maxCodePoints = 2000}): Chunk[]`.
- Produces `listModels({signal}): Promise<Model[]>`.
- Produces `translateChunk(chunk: Chunk, {model, signal}): Promise<Translation>`.
- All fetch URLs are same-origin `/api/...`; `translateChunk` attaches identity from its input, never from upstream output.

- [ ] Write `preserves ordered source text across chunks`: assert stable IDs, page-local indices, no chunk over 2,000 code points, intact surrogate pairs, and reconstructed normalized paragraphs matching the original.
- [ ] Test oversized paragraphs, punctuation-free strings, mixed Chinese/English, empty pages, and OCR-page rejection. Blank pages create no chunks; any `needs-ocr` page blocks the job.
- [ ] Test client response schema validation, `ApiError` mapping, signal forwarding, and exact request body `{model, text}` in `tests\translation\client.test.js`.

```js
const text = '\u{1F600}'.repeat(2001);
const chunks = chunkPages([
  { sourcePage: 1, kind: 'text', paragraphs: [text], warnings: [] },
]);
expect(chunks.map(chunk => [...chunk.text].length)).toEqual([2000, 1]);
expect(chunks.map(chunk => chunk.text).join('')).toBe(text);
expect(chunks.map(chunk => chunk.index)).toEqual([0, 1]);
```

- [ ] Run `npm test -- --run tests\pdf\chunks.test.js tests\translation\client.test.js`; expect red.
- [ ] Implement paragraph-first splitting with sentence preference and a code-point fallback. Never drop content to meet a limit.
- [ ] Implement the same-origin client and run the targeted tests plus lint; expect green. Checkpoint the task's files.

## Task 5: Generate a Valid Chinese PDF

**Depends on:** Tasks 1 and 4.

**Files:** Create the font/license assets, `src\pdf\layoutText.js`, `src\pdf\createChinesePdf.js`, `tests\pdf\layout.test.js`, `tests\pdf\output.test.js`.

**Interfaces:**
- Produces `wrapText(text: string, {font, fontSize, maxWidth}): string[]`.
- Produces `createChinesePdf({pages: SourcePage[], translations: Translation[], fontBytes: Uint8Array, signal, onProgress}): Promise<OutputPdf>`.
- Source-page ranges are contiguous and 1-based; output preserves source-page order and each source page starts a new output page.

- [ ] Obtain one static CJK font from its authoritative source, save the exact asset and matching license, and record source/checksum in README. Do not fetch fonts at translation time.
- [ ] Write wrapping tests for `'\u4e2d\u6587\u7ffb\u8bd1'`, mixed identifiers, long unbroken strings, explicit newlines, missing glyphs, and invalid available width. Assert every line fits and wrapping always advances.
- [ ] Write output tests for empty/incomplete/duplicate translation sets, blank pages, cancellation, multiple source pages, and overflow continuation pages. Assert correct `pageRanges` and no drawing outside body bounds.

Using the verified font and two complete translation records:

```js
const result = await createChinesePdf({
  pages, translations, fontBytes, signal, onProgress,
});
const reopened = await loadPdf(result.bytes.slice(), { signal });
expect(result.pageRanges[1].first).toBe(1);
expect(result.pageRanges[2].first).toBe(result.pageRanges[1].last + 1);
expect(reopened.numPages).toBe(result.pageRanges[2].last);
```

- [ ] Run `npm test -- --run tests\pdf\layout.test.js tests\pdf\output.test.js`; expect red.
- [ ] Implement font registration/embedding, preflight glyph coverage, measured wrapping, A4 pagination, and source-page footer labels. Missing required glyphs are an actionable error, not substitution with blank boxes.
- [ ] Reopen generated bytes using PDF.js and assert extractable Chinese text and source-page labels. PDF parsing alone is insufficient: render a fixture and inspect glyph visibility and margins in Task 8.
- [ ] Run the targeted tests plus build/lint; expect green. Checkpoint the task's files.

## Task 6: Add Cancellable, Retryable Job State

**Depends on:** Tasks 3, 4, and 5.

**Files:** Create `src\translation\runJob.js`, `src\translation\useTranslationJob.js`, `tests\translation\job.test.js`.

**Interfaces:**
- Produces `runJob({chunks, model, cachedTranslations, translate, signal, onProgress, onChunk}): Promise<Translation[]>`. Invoke `onChunk(translation)` for each successful new chunk so the hook can retain successes even when a later chunk fails.
- Produces `useTranslationJob(): {state, loadFile, selectModel, translate, cancel, retry, selectSourcePage}`.
- `state.status` is one of `idle`, `loading`, `ready`, `translating`, `generating`, `completed`, `cancelled`, `error`.
- `state` includes source document/pages, selected model/source page, progress, error, output, generated PDF.js document, and current job ID. The hook owns document/URL cleanup and loads bundled font bytes during generation.

- [ ] Write tests asserting sequential requests, correct progress, ordered results, one bounded transient retry, no retry for invalid/truncated output, and successful-chunk reuse after explicit retry.
- [ ] Write deferred-promise tests for cancel during inference, replacement during extraction, model change during generation, late response after cancellation, and unmount. Assert no stale state/output/download and all owned resources are released.

Using two chunks, a successful first translation, and a failing second request:

```js
await expect(runJob({
  chunks, model: 'fixture-local', cachedTranslations: [],
  translate, signal, onProgress, onChunk,
})).rejects.toThrow();
expect(onChunk).toHaveBeenCalledExactlyOnceWith({
  id: chunks[0].id, sourcePage: 1, index: 0, text: '\u4f60\u597d',
});
```

- [ ] Run `npm test -- --run tests\translation\job.test.js`; expect red.
- [ ] Implement job-scoped abort controllers and monotonically increasing job IDs. Ignore callbacks whose job ID is obsolete, even if upstream cancellation is imperfect.
- [ ] Separate cached successful translations from published output. Cache only within the same document/model session; clear it on either change. Do not persist it.
- [ ] Generate output only after the complete validated translation set exists; aborts never become a generic failure or publish partial output.
- [ ] Run the targeted tests plus lint; expect green. Checkpoint the task's files.

## Task 7: Connect the Two PDF Panes and Controls

**Depends on:** Tasks 2 and 6.

**Files:** Create `src\components\PdfPane.jsx`, `src\components\StatusBar.jsx`, `tests\ui\PdfPane.test.jsx`; modify `src\App.jsx`, `src\styles.css`, `tests\ui\App.test.jsx`.

**Interfaces:**
- Produces `PdfPane({document, pageNumber, pageCount, label, onPageChange}): ReactElement`.
- Produces `StatusBar({status, progress, error, warnings}): ReactElement`.
- Consumes `useTranslationJob`, `listModels`, and `OutputPdf.pageRanges`.

- [ ] Write UI tests for model discovery/unavailability, file selection, action enablement, progress, cancel/retry, OCR/password errors, visible limits, and preserved original preview after translation failure.
- [ ] Test source page 2 mapping to output pages 3-4; selecting a continuation page updates the corresponding source page without a feedback loop. Selecting a file/model invalidates download immediately.
- [ ] Test rendering-task cancellation on page/zoom change and unmount, canvas scaling, and resource ownership with a mocked PDF.js rendering task. Use real PDF.js in Task 8.

Using a completed-job hook fixture that becomes a loading job after a new upload:

```js
expect(screen.getByRole('button', { name: 'Download Chinese PDF' })).toBeEnabled();
await user.upload(screen.getByLabelText('Open PDF'), replacementFile);
expect(screen.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
expect(screen.queryByText('Translation complete')).not.toBeInTheDocument();
```

- [ ] Run `npm test -- --run tests\ui`; expect the new behavior tests to fail.
- [ ] Implement side-by-side labeled panes, independent zoom, linked page-range navigation, keyboard-accessible controls, live progress/error regions, and a stacked layout below 900 CSS pixels.
- [ ] Load generated PDF bytes into PDF.js for the right pane; do not substitute an HTML text view. Download the exact generated bytes as `<original-base-name>.zh-CN.pdf`, sanitize the filename, and revoke temporary object URLs.
- [ ] Run UI tests plus lint/build; expect green. Checkpoint the task's files.

## Task 8: Validate the Complete Edge Workflow and Document Operation

**Depends on:** Tasks 1-7.

**Files:** Create `playwright.config.js`, `tests\e2e\translator.spec.js`, `tests\e2e\fakeOllama.js`, `README.md`; modify scripts only as needed.

**Interfaces:**
- Produces `npm run test:e2e`, with Playwright's `msedge` channel.
- The deterministic upstream listens on a dedicated loopback port configured only in the test process; production remains fixed to port 11434.
- The real-model checklist uses actual Ollama and explicitly excludes the stub from translation-quality claims.

- [ ] Write browser tests for upload -> translate -> two rendered PDFs -> download -> reopen with PDF.js. Assert Chinese extracted text, no console errors, embedded glyph visibility, page mapping, and continuation rendering.
- [ ] Add browser cases for Ollama failure, scanned PDF, cancellation followed by replacement, and narrow-window layout. Fail unexpected external network requests; local assets must work without CDNs.

Using the deterministic upstream and a generated English fixture:

```js
await page.getByLabel('Open PDF').setInputFiles(fixturePath);
await page.getByRole('button', { name: 'Translate', exact: true }).click();
await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeEnabled();
const downloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'Download Chinese PDF' }).click();
const download = await downloadPromise;
expect(download.suggestedFilename()).toBe('english.zh-CN.pdf');
```

- [ ] Run `npm run test:e2e`; expect failure until integration/harness is complete. If Edge or Playwright tooling is missing, install only the required tooling after that failure; do not silently report Chromium as Edge.
- [ ] Finish integration and run `npm test -- --run`, `npm run lint`, `npm run build`, and `npm run test:e2e`; all must succeed. Verify both development and built production startup, then stop test-owned servers.
- [ ] Perform the real-Ollama check: verify documented cloud-disable configuration for the installed version, select a validated local model, translate a small English PDF, download/reopen it in Edge, and inspect Chinese text, numbers, line wrapping, and latency. If Ollama/model/hardware is unavailable, report this check as blocked, not passed.
- [ ] Write README with exact PowerShell startup commands, local ports, model/font prerequisites, file limits, errors, privacy assumptions, and explicit OCR/layout exclusions. Document that cancellation aborts the request but backend inference reclamation depends on Ollama.
- [ ] Inspect the final diff/file set for accidental document content, secrets, runtime CDNs, test artifacts, or unrelated files. Checkpoint the final files.

## Task Dependency Graph

```text
1 -> 2
1 -> 3
2,3 -> 4
1,4 -> 5
3,4,5 -> 6
2,6 -> 7
1-7 -> 8
```

Tasks 2 and 3 have independent implementation contexts after Task 1, but a native sequential execution is the default recommendation: the remaining workflow shares contracts and lifecycle state closely. No background-agent orchestration is necessary merely to produce or execute this plan.

## Final Acceptance Checklist

- [ ] English PDF rendered left and genuine Chinese PDF rendered right in Edge.
- [ ] Downloaded PDF matches preview bytes and independently reopens with visible/extractable Chinese.
- [ ] Verified local model inference, not merely mocked API success.
- [ ] Full-content chunking and output pagination; no silent truncation.
- [ ] Blank/scanned/protected/corrupt PDFs distinguished with actionable messages.
- [ ] Cancellation, retry, model changes, and file replacement do not leak stale results.
- [ ] Loopback boundaries, origin checks, limits, and validated model selection tested.
- [ ] Font and PDF.js worker are bundled with required licenses; no runtime CDN.
- [ ] Tests, lint, production build, and Edge integration pass; blocked external prerequisites are reported separately.
- [ ] No automatic document persistence or document contents in logs.

## Plan Self-Review

The analysis requirements map to Tasks 1/7 (interface), 2/4 (local translation),
3 (input and extraction), 5 (real Chinese output), 6 (recovery/lifecycle), and
8 (Edge, privacy, and real-model acceptance). Every Review Focus item has an
owning test task. Shared identities and page ranges consistently use the
contracts above; retries never mix document/model sessions.

This is a planning deliverable only. No dependencies were installed, no
application code was created, and no future test/build command above has been
claimed as executed. Read `analysis.md` alongside this plan and approve the
planning choices before implementation.
