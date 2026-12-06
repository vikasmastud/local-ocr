let worker = null;
let workerKey = '';
let creating = null;
let logger = () => {};
let errorHandler = (error) => console.error('[ocr]', error);

export function setOcrLogger(fn) {
  logger = typeof fn === 'function' ? fn : () => {};
}

export function setOcrErrorHandler(fn) {
  errorHandler = typeof fn === 'function' ? fn : (error) => console.error('[ocr]', error);
}

function tesseractAvailable() {
  return typeof window !== 'undefined' && window.Tesseract?.createWorker;
}

export function activeWorkerKey() {
  return workerKey;
}

export async function terminateOcrWorker() {
  if (!worker) return;
  const current = worker;
  worker = null;
  workerKey = '';
  try {
    await current.terminate();
  } catch {
    /* worker may already be gone */
  }
}

export async function ensureOcrWorker(languages) {
  if (!tesseractAvailable()) {
    throw new Error('The OCR engine did not load. Check your connection and refresh the page.');
  }
  const key = languages.join('+');
  if (worker && workerKey === key) return worker;

  if (creating) {
    if (creating.key === key) return creating.promise;
    // A worker for another language set is still coming up. Let it finish,
    // then replace it below so only one worker stays alive.
    try {
      await creating.promise;
    } catch {
      /* the replacement attempt below reports its own error */
    }
    if (worker && workerKey === key) return worker;
  }

  await terminateOcrWorker();

  const promise = window.Tesseract.createWorker(key, 1, { logger, errorHandler });
  const record = { key, promise };
  creating = record;
  try {
    const created = await promise;
    worker = created;
    workerKey = key;
    return created;
  } catch (error) {
    if (worker === null) workerKey = '';
    throw new Error(`Could not start the OCR worker. ${error?.message || ''}`.trim());
  } finally {
    if (creating === record) creating = null;
  }
}

function bboxUnion(boxes) {
  const valid = boxes.filter(Boolean);
  if (!valid.length) return null;
  return {
    x0: Math.min(...valid.map((b) => b.x0)),
    y0: Math.min(...valid.map((b) => b.y0)),
    x1: Math.max(...valid.map((b) => b.x1)),
    y1: Math.max(...valid.map((b) => b.y1)),
  };
}

function normalizeBox(box) {
  if (!box) return null;
  const x0 = Number(box.x0);
  const y0 = Number(box.y0);
  const x1 = Number(box.x1);
  const y1 = Number(box.y1);
  if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
  return { x0, y0, x1, y1 };
}

function normalize(data, { width, height, ms, languages, psm }) {
  const lines = [];
  const words = [];

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  for (const block of blocks) {
    const paragraphs = Array.isArray(block.paragraphs) ? block.paragraphs : [block];
    for (const paragraph of paragraphs) {
      const rawLines = Array.isArray(paragraph.lines)
        ? paragraph.lines
        : paragraph.words
          ? [paragraph]
          : [];
      for (const line of rawLines) {
        const rawWords = Array.isArray(line.words) ? line.words : [];
        const lineWords = rawWords.map((word) => ({
          text: String(word.text || '').trim(),
          confidence: Number.isFinite(word.confidence) ? word.confidence : null,
          bbox: normalizeBox(word.bbox),
        })).filter((word) => word.text && word.bbox);

        const bbox = normalizeBox(line.bbox) || bboxUnion(lineWords.map((word) => word.bbox));
        const text = String(line.text || lineWords.map((word) => word.text).join(' ')).replace(/\s+/g, ' ').trim();
        if (!text && !bbox) continue;

        const lineIndex = lines.length;
        const confidence = Number.isFinite(line.confidence)
          ? line.confidence
          : lineWords.length
            ? lineWords.reduce((sum, word) => sum + (word.confidence || 0), 0) / lineWords.length
            : null;

        lines.push({ text, bbox, confidence, words: lineWords });
        for (const word of lineWords) {
          words.push({ ...word, line: lineIndex });
        }
      }
    }
  }

  // Older/alternate shapes: words may sit directly under data.blocks[].words
  if (!lines.length && Array.isArray(data.lines)) {
    data.lines.forEach((line) => {
      const bbox = normalizeBox(line.bbox);
      const text = String(line.text || '').trim();
      if (bbox && text) {
        const lineIndex = lines.length;
        lines.push({ text, bbox, confidence: line.confidence ?? null, words: [] });
        words.push({ text, confidence: line.confidence ?? null, bbox, line: lineIndex });
      }
    });
  }

  const stringText = String(data.text || '')
    .replace(/\f/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  const lineText = lines.map((line) => line.text).filter(Boolean).join('\n');
  const confidence = Number.isFinite(data.confidence)
    ? data.confidence
    : words.length
      ? words.reduce((sum, word) => sum + (word.confidence || 0), 0) / words.length
      : null;

  return {
    text: stringText || lineText,
    confidence,
    lines,
    words,
    width,
    height,
    ms,
    languages,
    psm,
  };
}

function abortError() {
  const error = new Error('OCR cancelled');
  error.name = 'AbortError';
  return error;
}

function withAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}

export async function recognizeCanvas(canvas, { languages, psm, signal }) {
  if (signal?.aborted) throw abortError();
  const ocr = await ensureOcrWorker(languages);
  if (signal?.aborted) throw abortError();
  await withAbort(ocr.setParameters({
    tessedit_pageseg_mode: String(psm),
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
  }), signal);

  const started = performance.now();
  const result = await withAbort(ocr.recognize(canvas, {}, { blocks: true }), signal);
  const elapsed = performance.now() - started;
  return normalize(result.data, {
    width: canvas.width,
    height: canvas.height,
    ms: elapsed,
    languages,
    psm,
  });
}
