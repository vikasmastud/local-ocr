# local-ocr

Fast, private OCR that runs entirely in your browser. Drop in a scan, photo,
or PDF and get clean, copyable text with word-level boxes. Files never leave
the tab.

## Features

- Images (PNG, JPG, WEBP, BMP, GIF) and PDFs up to 40 pages
- OCR in 100+ Tesseract languages, up to 3 at a time
- Page segmentation presets and a local grayscale/contrast enhancement
- SVG overlay with line boxes, confidence highlights and word tooltips
- Text, word-confidence and JSON views
- TXT, Markdown and JSON downloads; clipboard copy
- Page rotation, zoom, PDF page strip and "all pages" reading
- Editorial design, responsive down to phones
- No uploads, no accounts, no server-side processing

## Run locally

The app uses ES modules, so it needs to be served over HTTP (opening
`index.html` directly will not work).

```bash
# from this directory
python3 -m http.server 4173
# then open http://localhost:4173
```

Or with the optional Vite dev server:

```bash
npm install
npm run dev
```

`npm run build` produces a static `dist/` folder that can be hosted on any
static host.

## Deploy

The included GitHub Actions workflow builds the app and publishes `dist/` to
GitHub Pages on every push to `main`. In the repository settings, set
**Pages → Source** to **GitHub Actions**.

Any static host works too — upload the contents of `dist/` after running
`npm run build`.

## How it works

1. The file is read into memory and rendered to a canvas locally.
2. Tesseract.js runs in a Web Worker using WebAssembly. The engine and language
   model are downloaded once from a public CDN and cached by the browser.
3. Tesseract returns text, line/word boxes and confidence values. The app
   normalizes these, draws the overlay and builds the export payloads.

No document data is sent anywhere. The only network requests are for the app
assets, fonts, the OCR engine, language models and PDF.js; none of those
requests include the selected file.

## Notes and limits

- First OCR run needs a network connection to fetch the engine and language
  data (roughly 10–20 MB depending on language). Later runs use the browser
  cache.
- Recognition is strongest on clean, printed text. Handwriting, stylized
  display type and very low-resolution scans will be less accurate.
- PDF.js is loaded on demand only when a PDF is opened.
- The 40-page cap keeps canvas memory bounded in the browser.
- Text is ephemeral: refresh or close the tab and the session is gone.

## Structure

```
index.html          markup, SVG icon sprite, sections
css/styles.css      design system, layout, components, responsive states
js/app.js           UI controller, file loading, OCR flow, export
js/ocr.js           Tesseract worker lifecycle and result normalization
js/pdf.js           lazy PDF.js loader and page renderer
js/languages.js     curated language models
js/sample.js        locally drawn sample document
assets/favicon.svg  favicon
```
