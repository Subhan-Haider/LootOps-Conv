# Visual Editor

Open **Visual Editor** from the main navigation, **Open PDF Visual Editor** from PDF Tools, or **Visual editor** from Image Studio. The Image Studio action carries over its rendered image and editable watermarks. A converted PDF also offers **Edit PDF visually** from its result preview, so documents supported by the converter can be annotated after export to PDF.

## Library research

| Technology | Fit for LootOps Convert |
| --- | --- |
| Konva and React Konva | A Canvas 2D scene graph with native rendering, hit detection, transforms, and a React layer. A Transformer gives eight drag handles and a rotation handle. Only the required Konva shapes are imported. [React Transformer example](https://konvajs.org/docs/react/Transformer.html) · [Minimal bundle](https://github.com/konvajs/react-konva#minimal-bundle) |
| Fabric.js | Its object model, controls, text editing, and JSON/SVG serialization suit full canvas editors. The current project benefits from React Konva's integration with the same React state used by the inspector, undo stack, and page hierarchy. [Fabric.js docs](https://fabricjs.com/docs/) |
| PixiJS | Its WebGL and WebGPU scene graph suits heavier animation and GPU-driven rendering. Handles and editing semantics would require application-level UI code for this document workload. [PixiJS scene objects](https://pixijs.com/8.x/guides/components/scene-objects) |
| Canvas 2D | A small shared drawing function renders overlay content in Konva and in the final raster export. Export replays the scene at document size to keep it independent of editor zoom. [Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) |
| SVG | Vector shapes, styling, and interaction can live in the DOM. LootOps Convert includes photo backgrounds, image composition, drawings, and bounded page previews in the same render surface, so Canvas 2D fits the existing engine. [SVG docs](https://developer.mozilla.org/en-US/docs/Web/SVG) |
| PDF.js | Renders PDF preview pages and thumbnails locally. Page viewports supply the displayed orientation and dimensions. [PDF.js examples](https://mozilla.github.io/pdf.js/examples/) |
| pdf-lib | Applies page order and rotation changes and writes overlays into the source PDF coordinate system. The original page content remains vector and selectable. [PDFPage API](https://pdf-lib.js.org/docs/api/classes/pdfpage) |
| node-qrcode and bwip-js | Build editable QR and Code 128 layers on demand. The application lazy-loads these encoders. [node-qrcode](https://github.com/soldair/node-qrcode) · [bwip-js](https://github.com/metafloor/bwip-js) |

Professional editing references informed the compact insert rail, visible layer order, selection handles, zoom controls, and contextual editing. LootOps Convert uses design patterns shared across editing tools and its own page and component styling. [Figma Design](https://www.figma.com/design/) · [Photopea workspace](https://www.photopea.com/learn/index.php?page=workspace) · [Konva snapping example](https://konvajs.org/docs/sandbox/Objects_Snapping.html) · [Konva multitouch example](https://konvajs.org/docs/sandbox/Multi-touch_Scale_Stage.html)

## Canvas operation

- Open a local raster image or PDF. Add text, watermarks, page numbers, logos, typed or drawn signatures, lines, arrows, highlights, basic shapes, stickers, icons, QR codes, and barcodes. Dropping an image on the canvas places it at the drop position.
- Drag a layer, grab a side or corner handle, or use the rotation handle. Shift constrains proportion while resizing. Double-click text or a code to edit it. Enter precise center coordinates, dimensions, rotation, opacity, or blend mode in the inspector.
- Shift-click or draw a selection marquee. Reorder layers by dragging in the panel. Group or ungroup them, toggle visibility and locking, or use the context menu for ordering, alignment, duplication, and clipboard actions.
- Use the wheel or a pinch gesture to zoom, and use the hand tool, middle mouse button, or Space while dragging to pan. Grid, rulers, snapping, fit, 1:1, and fullscreen controls are available above or below the canvas.
- The **Shortcuts** button lists copy, cut, paste, duplicate, delete, undo, redo, and movement shortcuts using the platform's modifier. Layer clipboard actions stay within the editor session. Pasting an image from the system clipboard adds an image layer.
- For a PDF, select a page thumbnail, drag thumbnails to reorder them, and use the page controls to duplicate, rotate, or remove pages. **Apply to pages** uses normalized positions to place or update copies of selected layers on other pages. Dynamic page number layers use the final page order.

## Export behavior

The editor keeps element dimensions and positions in document units. Pointer gestures convert from viewport coordinates back to that space before saving. Zoom and pan belong to the viewport. The raster exporter paints source and overlays at their underlying pixel size. PDF coordinates additionally account for crop-box origin, page rotation, and the PDF vertical axis.

PDF export retains the original vector content and selectable text. Compatible added text and shapes are emitted as PDF text and vector drawing commands. Non-encodable added text can be rasterized as its own overlay. Page duplication and reordering preserve page content and positions, while document-level structures such as bookmarks may need to be rebuilt after structural changes. Signatures are visible marks. The editor accepts documents up to 40 MB and PDFs up to 100 pages.

The editor keeps its working copy in memory. Export before leaving or replacing the document.

## Verification

```sh
npm test
npm run test:visual
```

The PDF tests render edited files with PDF.js to verify selectable original text, independent duplicate pages, crop and rotation positioning, compositing, and layer order. The Playwright suite exercises direct canvas manipulation, keyboard shortcuts, raster export dimensions, PDF export, and accessibility at desktop, tablet, and mobile sizes.
