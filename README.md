# LootOps Convert

LootOps Convert is a self-hosted file converter, PDF toolbox, and browser-based image editor. A single Node.js server serves the React interface and the conversion API.

[Quick start](#run-locally) · [Screenshots](#screenshots) · [Conversion catalog](#conversion-catalog) · [Design notes](docs/design.md)

![LootOps Convert home page with the format selectors, file picker, and workspace shortcuts](docs/screenshots/converter.webp)

## What you can do

- **Convert files** by picking individual files or a folder. Set a shared output format or choose one per file. Download results individually, together for up to three files, or as a ZIP for batches of four or more completed files.
- **Edit images in Image Studio** with live comparisons, resize and crop controls, filters, watermarks, and editable object layers. Studio processes and exports images on your device.
- **Edit images and PDFs visually** with text, shapes, signatures, and image layers. Drag, resize, rotate, or reorder layers and apply them across PDF pages. See the [Visual Editor guide](docs/visual-editor.md).
- **Organize PDFs** by merging, splitting, extracting, rotating, reordering, numbering, or watermarking pages.
- **Find tools and formats** through the searchable directory and compatibility catalog. Conversion History keeps recent exports and small image previews in your browser.

## Screenshots

[Browse the full screenshot gallery](docs/screenshots.md) for desktop and mobile views of the tools, editors, settings, dashboards, and conversion workflows.

| Image Studio | Visual Editor |
| --- | --- |
| ![Image Studio showing a photo preview, comparison controls, and export settings](docs/screenshots/image-studio.webp) | ![Visual Editor showing a selected text layer over an image and its layer properties](docs/screenshots/visual-editor.webp) |

| Mobile converter | Mobile tool directory |
| --- | --- |
| ![Phone layout of the converter with format selectors and large file and folder buttons](docs/screenshots/mobile-converter.webp) | ![Phone layout of the tool directory with search, file categories, and workspace cards](docs/screenshots/mobile-all-tools.webp) |

[View the full desktop tool directory](docs/screenshots/all-tools.webp).

## Sitemap Generator

Open [Sitemap Generator](http://127.0.0.1:5173/sitemap-generator), enter a public HTTP or HTTPS URL, and download `sitemap.xml`. The generator follows links in HTML, honors `robots.txt`, skips pages marked `noindex`, and lists up to 50 pages per run. It uses the application server to retrieve public pages. Sites that require sign-in or load links only after JavaScript runs may return fewer pages.

The [llms.txt Generator](http://127.0.0.1:5173/llms-txt-generator) uses the same crawl to build a Markdown index from discovered page titles and descriptions. Preview, copy, or download `llms.txt` from the results.

The app serves its own curated `/llms.txt`. Its `/sitemap.xml` lists available routes when `PUBLIC_ORIGIN` is configured.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Vite proxies API requests to port 8787. [Open the development site](http://127.0.0.1:5173).

To serve the production build, run the following commands.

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

The developer reference is available at `/api-docs`. It contains cURL, JavaScript, and Python examples and an interactive read-only capability request. The admin dashboard at `/admin` shows live queue state, conversion outcomes, and resource metrics. These metrics reflect the running process. Individual file names and content are excluded from the dashboard.

## Conversion catalog

The **Supported formats** screen and `GET /api/capabilities` expose the same compatibility matrix enforced by the server. Uploaded files must be readable by their selected engine.

| Area | Available operations and limitations |
| --- | --- |
| Images | JPEG, PNG, WebP, AVIF, GIF, TIFF, and supported BMP inputs. Outputs include those formats plus PDF and ICO. Browser-compatible formats run locally when their settings allow it. The image converter works with one frame of an animation. File format details vary by encoder. |
| Image Studio | Local previews and exports, including AVIF, TIFF, GIF, and advanced codec options. Supports comparisons, zoom, resize presets, cropping, filters, editable object layers, text and logo watermarks, and ZIP exports. Encoded size is measured for local outputs when the preview uses final dimensions. GIF exports one frame. Source metadata is discarded on Studio export. |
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
FILEFORM_TEST_URL=http://127.0.0.1:8787 npm run test:mobile
npm audit --omit=dev
```

The desktop UI and Visual Editor suites default to `http://127.0.0.1:8787`. The mobile suite defaults to the Vite server at `http://127.0.0.1:5173` and covers portrait phones, landscape phones, and tablets. Set `FILEFORM_TEST_URL` to use a different server. In PowerShell, set it with `$env:FILEFORM_TEST_URL = "http://127.0.0.1:8787"` before running `npm run test:mobile`. Set `FILEFORM_TEST_ADMIN` for authenticated dashboard coverage or `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium. Browser screenshots are written to `test-results/` by default.

See [design research and the UI system](docs/design.md) for design decisions, references, and the sample image.
