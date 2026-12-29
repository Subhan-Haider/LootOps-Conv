# Fileform

Fileform is a self-hosted file converter, PDF toolbox, and browser-based image editor. The React interface and Node conversion API ship from the same server.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open [the development site](http://127.0.0.1:5173). Vite proxies job requests to port 8787. To run the built site directly:

```sh
npm run build
npm start
```

Open [the built site](http://127.0.0.1:8787).

The npm FFmpeg package fetches a platform-specific executable during installation. Set `FFMPEG_PATH` to a maintained system FFmpeg if the download is unavailable or if your deployment manages native packages. FFmpeg needs the libx264, libvpx, libopus, and libmp3lame encoders for the complete media output catalog. Windows local testing used the bundled FFmpeg 6.1.1 build.

Install LibreOffice to enable presentation conversion and additional document inputs. If it is outside PATH, set `SOFFICE_PATH` to its executable. For Windows, `soffice.com` provides a CLI when available. The server checks for the engine before listing these tools. The local test environment did not have LibreOffice.

## Configuration

Copy `.env.example` to `.env` for local use. Use your deployment's secret store for hosted credentials.

| Variable | Behavior |
| --- | --- |
| `HOST`, `PORT` | Bind address and port. Defaults are `127.0.0.1` and `8787`. |
| `PUBLIC_ORIGIN` | Public site origin with no trailing slash. Enables sitemap generation and absolute metadata URLs. |
| `FILEFORM_API_KEYS` | Comma-separated API keys. An empty value disables external API access. |
| `FILEFORM_ADMIN_TOKEN` | Required for the administrator dashboard. An empty value disables dashboard access. |
| `FFMPEG_PATH` | Optional executable override for FFmpeg. |
| `SOFFICE_PATH` | Optional executable override for LibreOffice. |

The [Visual Editor](docs/visual-editor.md) adds a local canvas for image and PDF layers, direct transforms, page editing, and vector PDF overlays.

The developer reference is available at `/api-docs`. It contains cURL, JavaScript, and Python examples and an interactive read-only capability request. The admin dashboard at `/admin` shows live queue state, conversion outcomes, and resource metrics. These metrics reflect the running process. Individual file names and content are excluded from the dashboard.

## Conversion catalog

The **Supported formats** screen and `GET /api/capabilities` expose the same compatibility matrix enforced by the server. Uploaded files must be readable by their selected engine.

| Area | Available operations and limitations |
| --- | --- |
| Images | JPEG, PNG, WebP, AVIF, GIF, TIFF, and supported BMP inputs. Outputs include those formats plus PDF and ICO. Browser-compatible formats run locally when their settings allow it. The image converter works with one frame of an animation. File format details vary by encoder. |
| Image Studio | Local previews and standard exports. Supports comparison, zoom, transformations, resize presets, crop, trimming, filters, text and logo watermarks, multiple images, and ZIP exports. All Studio exports, including AVIF, TIFF, GIF, and advanced codec options, run locally. Encoded size is measured for local outputs when the preview uses final dimensions. GIF exports one frame. Source metadata is discarded on Studio export. |
| PDF | Merge, split, extract, rotate, reorder, remove pages, number pages, watermark, and object-stream optimization. Export a selected page as PNG/JPG or extract selectable text. PDF text extraction does not include OCR. Password and redaction workflows are outside the implemented catalog. |
| Video and audio | Convert common containers, extract audio, trim, set video height and FPS, and control relevant audio options. Preserves one video and one audio stream. Video-to-GIF creates an animation. Large media may exceed the two-minute or output-size limits. |
| Documents | TXT, Markdown, and HTML to TXT, sanitized HTML, or a simple text PDF. Built-in PDF export uses a basic Latin font and text layout. DOC, DOCX, ODT, and RTF inputs require LibreOffice. |
| Spreadsheets | Convert XLSX, CSV, TSV, and JSON. XLSX-to-text conversion uses the first sheet and its cell values. CSV and TSV do not preserve formulas, structured sheets, or styling. |
| Presentations | PPT, PPTX, and ODP to PDF when the optional LibreOffice engine is installed. |
| Archives | Repack ZIP, GZIP, and basic TAR. ZIP and TAR conversions use ordinary files and directories. Encrypted ZIP, specialized TAR entries, and RAR/7Z are outside the implemented catalog. |
| Utilities | Format JSON, encode/decode Base64, convert HEX to RGB/HSL, generate/scan QR codes, and verify file integrity with a local SHA-256 checksum. |

## Processing and limits

- Media and complex formats use real background jobs with two concurrent workers, disk-backed upload staging, bounded output, and timeouts.
- The API accepts up to 40 MB per request. The PDF merge tool accepts up to ten files within that limit. Other API conversions accept one file per job. The website's batch queue submits independent jobs and supports individual or ZIP downloads. Add files or a folder from the picker. Files from nested folders join the same queue.
- Server jobs use private tokens. The website deletes a job after retrieving its result. Unclaimed completed jobs are eligible for cleanup 15 minutes after job creation.
- The website stores local history metadata, reduced-size image previews, and appearance preferences in browser storage. It keeps completed file contents in the current queue until the page is left or the row removed.
- Office fidelity depends on the fonts and import filters installed on the server. There is no production service deployment, persistent multi-instance queue, account-backed key management, webhook delivery, or full Office/PDF and advanced media coverage in this checkout.

## Container and deployment

```sh
docker compose up --build
```

The default container uses system FFmpeg and runs as a non-root user with a read-only root, a bounded temporary volume, and CPU, memory, and process limits. Set `FILEFORM_WITH_OFFICE=true` before building to include LibreOffice. The compose port is loopback-only so a reverse proxy can handle public TLS. Docker was unavailable in the implementation environment, so the container build has not been executed here.

For a public deployment, set an HTTPS origin, configure the proxy to cap request body size at about 41 MB, preserve response streaming, and match upstream timeouts. Run untrusted document and media processing in isolated workers with restricted network access and kept-current native engines. The reference deployment is a single instance with in-process job state and host-local staging. Horizontal scale needs a shared queue, shared private output storage, persistent metrics, and distributed rate limits.

[Docker resource constraints](https://docs.docker.com/engine/containers/resource_constraints/) · [Sharp security notes](https://sharp.pixelplumbing.com/security/) · [FFmpeg licensing](https://ffmpeg.org/legal.html)

## Verification

```sh
npm run build
npm test
npm start
# In a separate terminal
npx playwright install chromium
npm run test:ui
npm run test:visual
npm audit --omit=dev
```

The browser suite uses `http://127.0.0.1:8787` by default. Set `FILEFORM_TEST_URL` to use another local port, `FILEFORM_TEST_ADMIN` for authenticated dashboard coverage, or `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium. It writes screenshots to `test-results/` by default. The test suite generates its own small PDF, image, spreadsheet, archive, and silent media fixtures.

See [design research and the UI system](docs/design.md) for design decisions, references, and the sample image.
