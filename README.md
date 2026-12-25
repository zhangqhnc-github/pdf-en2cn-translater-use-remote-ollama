# pdf-en2cn-translater

**Parallel** is a local React + Vite application for Microsoft Edge. Open an
English PDF, translate it with an Ollama model installed on Mac mini 6, read the English
and Chinese PDFs side by side, and download the Chinese PDF.

## Requirements

- Node.js 22.13+ or a newer supported LTS release.
- Microsoft Edge for browser use and the Edge integration tests.
- Ollama running on Mac mini 6, with an installed Chinese-capable
  text model. Set its URL in `ollama.config.json` as described below.
  Qwen models are a reasonable starting point; quality and
  speed depend on model size and your hardware.

The application does not install Ollama, pull models, use cloud translation
APIs, or upload documents to GitHub.

## Start in PowerShell

```powershell
npm ci
npm run dev
```

Open **http://127.0.0.1:5173** in Edge. Vite and the local API start together.
Ports 5173 and 3001 must be available. Stop both with Ctrl+C.

For a built application:

```powershell
npm run build
npm start
```

Open **http://127.0.0.1:3001**. The Node server serves the built frontend and API.
Use these exact loopback addresses; arbitrary hosts and origins are rejected.

## Connect to Ollama on Mac mini 6

Only the Ollama upstream is remote; the browser and Node API still use the
loopback addresses above. Model discovery and translation both use the same
upstream, with **no automatic fallback to localhost**.

### Set the Ollama URL

Edit **`ollama.config.json`** in the project root:

```json
{
  "baseUrl": "http://mac-mini-6.local:11434"
}
```

Replace `baseUrl` with your Ollama machine's actual hostname or LAN IP, such as
`http://192.168.1.6:11434`, then start or restart the app:

```powershell
npm run dev
# Or, for the built app: npm start
```

The `loadOllamaConfig()` function in `server\config.js` reads this file.
It accepts HTTP and HTTPS URLs, removes trailing slashes, and rejects invalid
URLs, embedded credentials, query parameters, and fragments. Use the Ollama
server root only, not an endpoint such as `/chat/completions` or `/v1`, because
the app appends `/api/tags`, `/api/show`, and `/api/chat` to it. Without an
environment override, a missing or invalid file stops startup with an error
instead of using a fixed host.

For a temporary override, set the server-side environment variable in the
same PowerShell window before starting the app. **`OLLAMA_BASE_URL` takes
precedence over the file**:

```powershell
$env:OLLAMA_BASE_URL = "http://192.168.1.6:11434" # Replace with the Mac's actual IP.
npm run dev
# Or, for the built app: npm start
```

To return to the saved file settings:

```powershell
Remove-Item Env:OLLAMA_BASE_URL -ErrorAction SilentlyContinue
```

Restart the Node API after changing either setting. A rebuild is not needed.
The browser cannot supply or change this URL. Configuration is read relative
to the server files, not the terminal's working directory.

### Prepare the Mac

On the **Mac**, quit any existing Ollama process yourself, then run a foreground
server in Terminal, allowing LAN connections and disabling cloud features:

```sh
OLLAMA_HOST=0.0.0.0:11434 OLLAMA_NO_CLOUD=1 ollama serve
```

Allow incoming Ollama connections through the Mac firewall only on a trusted
private network. Do not expose port 11434 to the Internet: Ollama's HTTP API
does not provide authentication by default. No browser CORS change is needed;
the Windows Node API makes these requests.

Check connectivity from Windows:

```powershell
Invoke-RestMethod "http://mac-mini-6.local:11434/api/tags"
```

Use the configured IP/hostname instead if different. If the hostname does not
resolve, find the Mac's actual address in its network settings and update
`ollama.config.json`; if the request is refused or times out, check the listener,
firewall, and that both machines can reach each other.

Before translating private documents, verify the **Mac's** Ollama logs show
`Ollama cloud disabled: true`. Alternatively, set `"disable_ollama_cloud": true`
in its Ollama `server.json` configuration and restart Ollama. Changing this
application's environment does not reconfigure a running Ollama process.

Install your chosen model on the **Mac**, in a separate Terminal, for example:

```sh
ollama pull qwen3:4b
```

To run Ollama on the Windows machine instead, you must explicitly opt in:

```powershell
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
```

Initial model downloads require Internet access and disk space. The app
discovers installed local models (GGUF or MLX/safetensors), checks their
metadata and text-generation capability, and rejects identifiable cloud models. Discovery is **not** proof
that an independently configured Ollama server has cloud features disabled.

Reference: https://docs.ollama.com/faq

## Use

1. Choose **Open PDF**. The original appears on the left.
2. Choose an installed **Local model**. Use **Refresh** after installing one.
3. Navigate to the English page you want, then choose **Translate**. Each click
   translates only that page. Progress shows chunk translation and PDF generation.
4. Read the generated Chinese PDF on the right, with the source artwork and
   positioned Chinese text. Source-page navigation links
   the panes; Chinese continuation pages map back to their source page.
5. Repeat for other pages as needed. Completed translations are collected in
   source-page order; pages not yet translated are not included.
6. Choose **Download Chinese PDF**. The download contains the completed pages,
   named `<original>.zh-CN.pdf`.

Each pane has independent zoom and scrolling. **Cancel** stops the current
request and suppresses late output. **Retry** reuses successful chunks only
within the same document/model session. Replacing a file or changing the model
invalidates the prior output immediately.
Navigating to an untranslated page shows an empty Chinese pane, not another
page's translation. Translating an already completed page reuses its cached
translation.

## Scope and limits

- Simplified Chinese; input PDFs up to **25 MiB**, with **no page-count limit**.
  Available browser memory and local hardware still constrain large documents.
- Scanned/image-only and artwork-only pages need OCR and cannot be translated;
  other pages in the same document can still be translated.
  Truly blank pages are preserved as labeled blank output pages.
- Password-protected and corrupt PDFs produce actionable errors.
- Output retains source page size/orientation and rasterized artwork, including
  images and table lines. Chinese text is searchable PDF text positioned in
  the corresponding extracted regions with approximate font size, color,
  bold, and italic emphasis. The bundled Chinese font replaces original fonts.
- Text is fitted down to a minimum of 8 points; remaining text is preserved
  on labeled continuation pages. Those pages retain source-page mapping.
  Rotated/vertical text is also placed on continuation pages.
- This is not a pixel-identical or editable vector clone. Dense tables, mixed
  styling, text clipping, and complex layouts need manual review. Artwork
  rasterization is capped at 1.5 scale and 4 million pixels (4096 per side).
  Forms, active annotations, digital signatures, and English text embedded
  in images are not preserved or translated as editable objects.
- Extraction and block grouping use bounded layout heuristics; translations
  stay associated with individual text regions. Translation quality is not guaranteed.
- One inference request at a time. Chunks are at most 2,000 Unicode code
  points; token fit still depends on the model. Empty/truncated output blocks export.
- Requests time out after 180 seconds; a transient error is retried once.
- The full CJK font is embedded to avoid a browser-only CFF subsetting defect.
  Even short output PDFs are approximately 14-17 MiB; large local bundles and
  first-time PDF rendering are expected.

All app scripts, the PDF.js worker, and the font are local assets. Document
contents stay in application memory and are sent to the configured Ollama
server (Mac mini 6 by default) over the network; the application
does not put them in logs, browser storage, or automatic disk caches.
Ollama's own configuration/logging/caching is outside the app's control.
Cancellation aborts HTTP work; GPU/inference reclamation depends on Ollama.

## Verify

```powershell
npm test -- --run
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

Tests exercise the local API policy, real PDF extraction and Chinese output,
Unicode chunking, retry/cancellation, document replacement, and rendering cleanup.
`test:e2e` uses the installed **Microsoft Edge**, a built frontend, and an
explicitly fake local Ollama upstream on dedicated test ports 3101 and 14334.
It checks download/reopening, scanned/protected input, continuation pages,
model changes, failure recovery, and narrow-window layout. It does not verify
real model inference or translation quality.

For a real-Ollama smoke check, verify cloud-disable configuration, launch the
app normally, translate a small English PDF, then independently reopen the
download in Edge. Check visible Chinese, intact numbers/units, line wrapping,
and latency. Report unavailable Ollama/models separately from passing stubbed tests.

## Font license

`public\fonts\NotoSansSC-Regular.otf` is Noto Sans CJK SC Regular from:

https://github.com/googlefonts/noto-cjk/blob/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf

It is redistributed under the SIL Open Font License 1.1, included in
`public\fonts\OFL.txt`.

Original asset SHA-256:
`2C76254F6FC379FDDFCE0A7E84FB5385BB135D3E399294F6EEB6680D0365B74B`.

## Design documents

- `analysis.md`: requirements, alternatives, and original proposed design.
- `docs\superpowers\plans\2026-12-19-pdf-translator.md`: implementation plan,
  public interfaces, and acceptance checklist.
