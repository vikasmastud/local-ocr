const PDFJS_VERSION = '4.10.38';
const PDFJS_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`;
const WORKER_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

let pdfjsPromise = null;

export function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(PDFJS_URL)
      .then((mod) => {
        const lib = mod.default?.getDocument ? mod.default : mod;
        lib.GlobalWorkerOptions.workerSrc = WORKER_URL;
        return lib;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw new Error(`Could not load the PDF renderer. ${error?.message || ''}`.trim());
      });
  }
  return pdfjsPromise;
}

export async function loadPdfDocument(file) {
  const pdfjs = await getPdfjs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
    return await task.promise;
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new Error('This PDF is password protected. Remove the password and try again.');
    }
    if (error?.name === 'InvalidPDFException') {
      throw new Error('This file is not a valid PDF.');
    }
    throw new Error(error?.message || 'Could not open this PDF.');
  }
}

export async function renderPdfPage(pdf, pageIndex, targetMax = 2400) {
  const page = await pdf.getPage(pageIndex + 1);
  const base = page.getViewport({ scale: 1 });
  const longest = Math.max(base.width, base.height);
  const scale = Math.min(3, Math.max(1, targetMax / longest));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}
