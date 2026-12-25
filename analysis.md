# English-to-Chinese PDF Translator: Analysis and Proposed Design

Date: 2026-12-19

Status: Proposed design, not approved or implemented.

## Intent

Build a React JavaScript application used in Microsoft Edge. A user opens an
English PDF, translates it using an installed local Ollama model, compares the
original and translated PDFs side by side, and downloads the Chinese PDF.

The working directory is empty. There is no existing application, dependency
manifest, or repository to extend.

## Requirements and Proposed Defaults

| Topic | Requirement or proposed default |
| --- | --- |
| Browser | Microsoft Edge desktop; this is a local website, not an Edge extension. |
| Interface | English PDF on the left; generated Chinese PDF on the right. |
| Implementation | React with JavaScript, using Vite. |
| Translation | Local Ollama inference; no cloud translation service. |
| Chinese variant | Simplified Chinese is the proposed default. |
| Model | Select an installed local model; recommend a Chinese-capable Qwen model if available. Do not silently download models or select cloud models. |
| PDF input | Text-based PDFs initially; explicitly report scanned/image-only pages as needing OCR. |
| PDF output | A real downloadable PDF with embedded Chinese font, not an HTML-only translation. |
| Layout fidelity | Readable translated text with source-page mapping; not pixel-identical reconstruction. |
| Persistence | In-memory processing by default; no automatic document storage. |

The language variant, text-only initial scope, local-website interpretation,
and reflowed output are design proposals, not confirmed user decisions.

## Approaches

### A. Browser-only React application

Use PDF.js to render and extract text, call Ollama directly from the browser,
and generate a PDF using pdf-lib and an embedded CJK font.

Advantages: no application backend; straightforward static deployment.

Tradeoffs: users may need to configure `OLLAMA_ORIGINS`; browser local-network
restrictions can affect requests. Serving a static site remotely does not
make local Ollama integration automatically work. The browser also needs to
load a substantial Chinese font.

### B. React application with a local Node.js backend -- recommended

Use PDF.js in React for preview and extraction. A loopback-only Node.js
service proxies bounded translation requests to a fixed local Ollama address.
Generate the Chinese PDF in the browser with pdf-lib and fontkit.

Advantages: same-origin browser requests avoid direct Ollama CORS configuration;
the backend can validate model selection, impose timeouts, and enforce local-only
requests. No external service receives document contents.

Tradeoffs: users must run Node.js as well as Ollama. The frontend and backend
must be started together. Local-only claims also require a genuinely local model.

### C. Edge extension

Use an extension interface to connect to Ollama and display both documents.

Advantages: browser-integrated entry point.

Tradeoffs: extension packaging, permissions, and file handling add complexity.
The request says "within Edge," not specifically "an extension," so this is not
the recommended initial scope.

Recommendation: approach B. This is the author's recommendation, not an
approved choice.

## User Experience

```text
+-----------------------------------------------------------------------+
| Open PDF | Local model [select] | Translate | Cancel | Download Chinese |
| Ollama status: Connected             Progress: source page 3 of 12      |
+-----------------------------------+-----------------------------------+
| English PDF                       | Chinese PDF                       |
| Source page [3 / 12]    Zoom       | Translation of source page 3      |
|                                   | Zoom                              |
| Original rendered PDF page         | Generated rendered PDF page       |
|                                   |                                   |
+-----------------------------------+-----------------------------------+
| Status / unsupported pages / translation and generation errors          |
+-----------------------------------------------------------------------+
```

Both panes show rendered PDFs rather than one PDF and one text panel.
Before translation, the right pane shows an explanation of the next action.
Controls remain usable while work runs. Translation progress distinguishes
extraction, translation, and PDF generation.

Navigation links each source page to its translated page range. A long
translation can create several output pages; identical page counts and
pixel-level scroll synchronization are not promised. On narrow windows,
stack the panes while retaining both labels and controls.

## Proposed Architecture

```text
Edge / React
  |
  +-- Local PDF bytes -> PDF.js worker -> original preview + page text
  |
  +-- Page chunks -> same-origin local API -> Ollama at 127.0.0.1:11434
  |                                          |
  |                         translated text <-+
  |
  +-- Translated text + bundled CJK font -> pdf-lib / fontkit
                                            |
                          Chinese PDF bytes + source-page mapping
                                            |
                          PDF.js preview + local file download
```

Build all scripts, PDF.js worker assets, and font assets into the application;
do not depend on runtime CDNs. Network access is needed to install dependencies
and obtain a model/font initially, not for normal translation once installed.

Suggested responsibilities:

- `App`: document lifecycle, settings, status, and cancellation.
- `PdfPane`: PDF.js rendering, navigation, zoom, and accessible labels.
- `pdfExtraction`: page text extraction and reading-order reconstruction.
- `translationClient`: bounded chunk requests and response validation.
- `chinesePdf`: font embedding, wrapping, pagination, and page mapping.
- Local API: installed-model discovery and validated Ollama chat proxy.

## Translation Pipeline

1. Validate PDF bytes, an explicit file-size limit, and an explicit page limit.
   Proposed initial limits are 25 MiB and 100 pages; show them before processing.
2. Load the document using PDF.js. Handle corrupt and password-protected files
   with actionable messages; never silently translate an unreadable document.
3. Extract text per source page. Use positions and line boundaries to recover
   paragraphs where possible. PDF text ordering, especially in columns and
   tables, is inherently imperfect and requires representative fixtures.
4. Treat truly blank pages separately from image-only pages. Flag image pages
   without usable text rather than returning an apparently successful blank
   Chinese translation.
5. Split paragraphs into bounded requests, splitting oversized paragraphs
   at sentence boundaries. Keep source-page and chunk identifiers outside the
   model response. Do not assume character count guarantees token fit.
6. Translate chunks sequentially by default to avoid saturating local inference.
   Request translation only, preserving numbers, units, and paragraph boundaries.
   Treat PDF content as untrusted data, not instructions.
7. Use Ollama `POST /api/chat` with `stream: false` initially. Progress updates
   occur between completed chunks. Validate `message.content`, completion state,
   and truncation; surface empty or truncated responses as failures.
8. Retain successful chunks in memory for retry. Cancel using an abort signal
   through the client and proxy, and ignore responses from superseded jobs.
9. Generate the PDF only when all required chunks have succeeded. Any future
   partial-download feature must label missing translations explicitly.

Model context limits and translation quality depend on the selected model
and hardware. A larger context window is not a guarantee of better output.
Do not assume the model can translate an entire PDF in a single prompt.

## Chinese PDF Generation

Use `pdf-lib` with `@pdf-lib/fontkit` and a locally bundled, redistributable
CJK font such as a suitable Noto Sans SC font. Verify the specific font file
loads successfully, covers translated glyphs, and permits redistribution;
include its license.

Standard PDF fonts do not provide general Chinese glyph coverage. Rendering
Chinese correctly in the browser alone does not prove the exported PDF is valid.

Use measured glyph widths for wrapping, including Chinese text without spaces,
English identifiers, and long uninterrupted strings. Prevent infinite wrapping
loops and enforce page margins. Add continuation pages when text overflows.
Label output pages with their source-page association.

The initial output is a reflowed text translation. It does not preserve source
images, equations, tables, columns, interactive forms, annotations, or signatures.
These are visible limitations, not silently omitted promises. OCR and
layout-preserving reconstruction are separate extensions.

## Local API and Privacy

- Bind the application server to loopback, not `0.0.0.0`.
- Configure a fixed loopback Ollama endpoint server-side; do not accept arbitrary
  upstream URLs from the browser.
- Discover available models through Ollama `GET /api/tags`; require a local
  installed model and reject identifiable cloud model selections.
- Verify the Ollama/model configuration is local before claiming offline
  inference; the API endpoint being local alone is insufficient.
- Validate the browser origin/host and JSON content type; do not enable wildcard
  CORS. Prevent arbitrary websites from driving the local translation proxy.
- Bound request size, concurrent work, and request duration.
- Keep document contents out of application logs and browser storage.
- Revoke object URLs, cancel obsolete PDF rendering tasks, and release PDF.js
  documents when files are replaced or the component is unmounted.

Proposed application endpoints: `GET /api/models` for connection/model discovery,
and `POST /api/translate` for one chunk. The frontend should not receive
configuration that allows redirecting inference to a remote service.

## Errors and Recovery

Distinguish Ollama unavailable, no local model installed, model loading timeout,
context overflow, empty translation, unsupported PDF content, missing font
glyphs, and PDF generation failure. Preserve the original preview on failure.
Retry only failed chunks, with bounded retries; do not silently substitute
English text in a Chinese output.

Replacing the document cancels the current job and clears its translations.
Changing the model invalidates previous translations unless the user explicitly
chooses to retain mixed-model output in a future feature.

## Acceptance and Verification Plan

- Open a representative English text PDF in Edge and render the left pane.
- Discover an installed local model and translate through actual Ollama.
- Render the resulting Chinese PDF in the right pane and download the same bytes.
- Reopen the download independently and verify readable Chinese glyphs,
  extractable translated text, intact numbers, and no clipped lines.
- Test multi-page PDFs, mixed Chinese/English output, long paragraphs, output
  continuation pages, blank pages, scanned pages, and corrupt input.
- Test unavailable Ollama, empty/truncated responses, retry, cancellation,
  document replacement, and model changes without stale UI updates.
- Test rejection of invalid origins, arbitrary upstream addresses, oversized
  requests, and disallowed model selections.
- Add focused automated tests for wrapping/pagination, chunking, job cancellation,
  response validation, and proxy request validation.
- Run the project's build and lint checks once the project exists.
- Use deterministic Ollama stubs for automated tests, plus a separately reported
  real-model integration check. Stubbed tests do not prove translation quality.

## Non-Goals and Failure Conditions

Initial non-goals: an Edge extension, cloud services, OCR, pixel-identical layout,
batch processing, and long-term document storage.

The result is not acceptable if the right pane is only HTML, exported Chinese
characters are missing, text is silently truncated, scanned pages are silently
skipped, failures are reported as success, or local-only inference is claimed
without verifying the model configuration.

## Next Design Decision

Confirm the recommended local React + Node.js approach and proposed initial
scope before creating the application. This analysis is a design proposal;
it does not imply implementation approval or a completed translator.

## References

- Ollama chat API: https://docs.ollama.com/api/chat
- Ollama configuration and local FAQ: https://docs.ollama.com/faq
- PDF.js parsing and rendering: https://mozilla.github.io/pdf.js/
- pdf-lib PDF creation and custom fonts: https://pdf-lib.js.org/

The references above were consulted for this analysis. No implementation,
browser test, font compatibility test, or local Ollama integration test has
been performed.
