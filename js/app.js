import { LANGUAGES, LANG_MAP, POPULAR, languageLabel, languageName } from './languages.js';
import { createSampleFile } from './sample.js';
import { loadPdfDocument, renderPdfPage } from './pdf.js';
import {
  setOcrLogger,
  setOcrErrorHandler,
  recognizeCanvas,
  terminateOcrWorker,
} from './ocr.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'local-ocr:settings:v1';
const PSM_LABELS = {
  '3': 'Auto layout',
  '4': 'Single column',
  '6': 'Single block',
  '7': 'Single line',
  '11': 'Sparse text',
};
const MAX_PAGES = 40;
const MAX_IMAGE_BYTES = 60 * 1024 * 1024;
const MAX_PDF_BYTES = 120 * 1024 * 1024;

const els = {
  fileInput: $('fileInput'),
  heroChoose: $('heroChoose'),
  heroSample: $('heroSample'),
  emptySample: $('emptySample'),
  dropzone: $('dropzone'),
  replaceBtn: $('replaceBtn'),
  removeBtn: $('removeBtn'),
  viewer: $('viewer'),
  viewerLoading: $('viewerLoading'),
  fileName: $('fileName'),
  fileMeta: $('fileMeta'),
  pageCanvas: $('pageCanvas'),
  overlay: $('overlay'),
  scanbeam: $('scanbeam'),
  canvasScroll: $('canvasScroll'),
  canvasWrap: $('canvasWrap'),
  pageStrip: $('pageStrip'),
  rotateLeft: $('rotateLeft'),
  rotateRight: $('rotateRight'),
  overlayToggle: $('overlayToggle'),
  zoomIn: $('zoomIn'),
  zoomOut: $('zoomOut'),
  zoomLabel: $('zoomLabel'),
  docHint: $('docHint'),
  studio: $('studio'),

  langTrigger: $('langTrigger'),
  langLabel: $('langLabel'),
  langPopover: $('langPopover'),
  langSearch: $('langSearch'),
  langList: $('langList'),
  langCount: $('langCount'),
  langDone: $('langDone'),
  langClose: $('langClose'),

  optionsTrigger: $('optionsTrigger'),
  optionsPopover: $('optionsPopover'),
  optionsClose: $('optionsClose'),
  psmLabel: $('psmLabel'),
  enhanceToggle: $('enhanceToggle'),

  readBtn: $('readBtn'),
  readBtnLabel: $('readBtnLabel'),
  readAllBtn: $('readAllBtn'),
  cancelBtn: $('cancelBtn'),

  emptyState: $('emptyState'),
  emptyTitle: $('emptyTitle'),
  emptyCopy: $('emptyCopy'),
  stepDocLi: $('stepDocLi'),
  stepLangLi: $('stepLangLi'),
  stepReadLi: $('stepReadLi'),
  stepDoc: $('stepDoc'),
  stepLang: $('stepLang'),
  stepRead: $('stepRead'),

  resultView: $('resultView'),
  resultBadge: $('resultBadge'),
  statConfidence: $('statConfidence'),
  confBar: $('confBar'),
  statTime: $('statTime'),
  statPage: $('statPage'),
  statWords: $('statWords'),
  statLines: $('statLines'),
  statLang: $('statLang'),
  tabWordsCount: $('tabWordsCount'),
  textPane: $('textPane'),
  wordsPane: $('wordsPane'),
  jsonPane: $('jsonPane'),
  copyBtn: $('copyBtn'),
  downloadBtn: $('downloadBtn'),
  downloadMenu: $('downloadMenu'),
  resultFootLeft: $('resultFootLeft'),

  processingView: $('processingView'),
  procStage: $('procStage'),
  procTitle: $('procTitle'),
  procCopy: $('procCopy'),
  procBar: $('procBar'),
  procPercent: $('procPercent'),
  procPage: $('procPage'),

  studioStatusMon: $('studioStatusMon'),
  toast: $('toast'),
  boxTip: $('boxTip'),
  tabs: Array.from(document.querySelectorAll('.tab')),
};

const state = {
  file: null,
  kind: null,
  pdf: null,
  numPages: 0,
  current: 0,
  imageCanvas: null,
  pageStates: [],
  pageCache: new Map(),
  workingCanvas: null,
  renderToken: 0,
  loading: false,
  processing: false,
  abort: false,
  langs: ['eng'],
  psm: '3',
  enhance: false,
  overlay: true,
  zoom: 1,
  view: 'text',
  currentResult: null,
  activeWord: null,
  progressBase: 0,
  progressSpan: 1,
  jobStart: 0,
  runToken: 0,
  ocrAbort: null,
};

let toastTimer = 0;
let lastProgressPct = 0;

/* ---------------- Boot ---------------- */

function init() {
  loadSettings();
  syncSettingsUI();
  renderLangList();
  updateLangUI();
  updateDocChrome();
  updateEmptyState();
  updateReadAvailability();
  bindEvents();
  setStudioStatus('local-ocr idle · waiting for input');
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (Array.isArray(saved.langs)) {
      const unique = [...new Set(saved.langs)].filter((code) => LANG_MAP.has(code));
      if (unique.length) state.langs = unique.slice(0, 3);
    }
    if (saved.psm && PSM_LABELS[String(saved.psm)]) state.psm = String(saved.psm);
    if (typeof saved.enhance === 'boolean') state.enhance = saved.enhance;
    if (typeof saved.overlay === 'boolean') state.overlay = saved.overlay;
  } catch {
    /* ignore malformed settings */
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      langs: state.langs,
      psm: state.psm,
      enhance: state.enhance,
      overlay: state.overlay,
    }));
  } catch {
    /* storage can be disabled */
  }
}

function syncSettingsUI() {
  els.enhanceToggle.checked = state.enhance;
  const input = document.querySelector(`input[name="psm"][value="${state.psm}"]`);
  if (input) input.checked = true;
  els.psmLabel.textContent = PSM_LABELS[state.psm] || 'Auto layout';
  els.optionsTrigger.setAttribute('aria-label', `Page layout: ${PSM_LABELS[state.psm] || 'Auto layout'}`);
  els.overlayToggle.setAttribute('aria-pressed', String(state.overlay));
  updateOverlayIcon();
  updateLangUI();
}

/* ---------------- Toast + popovers ---------------- */

function toast(message, type = 'info') {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', type === 'error');
  els.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, type === 'error' ? 4800 : 3200);
}

function openLangPicker() {
  closeOptions();
  els.langPopover.hidden = false;
  els.langTrigger.setAttribute('aria-expanded', 'true');
  els.langSearch.value = '';
  renderLangList();
  window.setTimeout(() => els.langSearch.focus(), 30);
}

function closeLangPicker() {
  if (els.langPopover.hidden) return;
  els.langPopover.hidden = true;
  els.langTrigger.setAttribute('aria-expanded', 'false');
}

function openOptions() {
  closeLangPicker();
  els.optionsPopover.hidden = false;
  els.optionsTrigger.setAttribute('aria-expanded', 'true');
}

function closeOptions() {
  if (els.optionsPopover.hidden) return;
  els.optionsPopover.hidden = true;
  els.optionsTrigger.setAttribute('aria-expanded', 'false');
}

function closeDownloadMenu() {
  if (els.downloadMenu.hidden) return;
  els.downloadMenu.hidden = true;
  els.downloadBtn.setAttribute('aria-expanded', 'false');
}

/* ---------------- Language picker ---------------- */

function byName(a, b) {
  return a.name.localeCompare(b.name, 'en');
}

function createLangRow(lang) {
  const selected = state.langs.includes(lang.code);
  const row = document.createElement('label');
  row.className = `lang-row${selected ? ' is-selected' : ''}`;
  row.dataset.code = lang.code;

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = lang.code;
  input.checked = selected;
  input.setAttribute('aria-label', `${lang.name} OCR language`);

  const check = document.createElement('span');
  check.className = 'lang-check';

  const name = document.createElement('span');
  name.className = 'lang-name';
  name.append(document.createTextNode(lang.name));
  const small = document.createElement('small');
  small.textContent = lang.code;
  name.append(small);

  const native = document.createElement('span');
  native.className = 'lang-native';
  native.lang = lang.code;
  native.dir = 'auto';
  native.textContent = lang.native;

  row.append(input, check, name, native);
  return row;
}

function renderLangList(query = '') {
  const q = query.trim().toLowerCase();
  const matches = (lang) => !q
    || lang.name.toLowerCase().includes(q)
    || lang.native.toLowerCase().includes(q)
    || lang.code.toLowerCase().includes(q);

  const matching = LANGUAGES.filter(matches);
  els.langList.replaceChildren();

  if (!matching.length) {
    const empty = document.createElement('p');
    empty.className = 'lang-empty';
    empty.textContent = 'No language matches that search.';
    els.langList.append(empty);
    return;
  }

  const addGroup = (title, langs) => {
    if (!langs.length) return;
    const label = document.createElement('div');
    label.className = 'lang-group-label';
    label.textContent = title;
    els.langList.append(label);
    for (const lang of langs) els.langList.append(createLangRow(lang));
  };

  if (q) {
    addGroup('Results', matching.sort(byName));
  } else {
    const popular = POPULAR.map((code) => LANG_MAP.get(code)).filter(Boolean);
    addGroup('Popular', popular);
    addGroup('All languages', LANGUAGES.filter((lang) => !POPULAR.includes(lang.code)).sort(byName));
  }
}

function updateLangUI() {
  const label = languageLabel(state.langs);
  els.langLabel.textContent = label;
  els.langLabel.title = state.langs.map(languageName).join(' + ');
  els.langCount.textContent = `${state.langs.length} / 3 selected`;
  els.stepLang.textContent = label;
  els.langTrigger.setAttribute('aria-label', `OCR languages: ${label}`);
}

function onLangListChange(event) {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;
  const code = input.value;
  const row = input.closest('.lang-row');

  if (input.checked) {
    if (state.langs.length >= 3) {
      input.checked = false;
      toast('Up to 3 languages at a time. Remove one first.');
      return;
    }
    if (!state.langs.includes(code)) state.langs.push(code);
  } else {
    if (state.langs.length === 1) {
      input.checked = true;
      toast('Keep at least one language selected.');
      return;
    }
    state.langs = state.langs.filter((item) => item !== code);
  }

  row?.classList.toggle('is-selected', input.checked);
  updateLangUI();
  updateReadAvailability();
  updateEmptyState();
  saveSettings();
  if (state.pageStates[state.current]?.result && !state.processing) {
    toast('Language updated. Read the page again to apply it.');
  }
}

/* ---------------- Document chrome ---------------- */

function pad2(num) {
  return String(num).padStart(2, '0');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateDocChrome() {
  const hasFile = Boolean(state.file) && state.numPages > 0;
  els.replaceBtn.hidden = !hasFile;
  els.removeBtn.hidden = !hasFile;
  els.dropzone.hidden = hasFile || state.loading;
  els.viewer.hidden = !hasFile && !state.loading;
  els.viewerLoading.hidden = !state.loading;
  if (hasFile) {
    els.fileName.textContent = state.file.name;
    els.fileMeta.textContent = pageMetaText();
    els.canvasWrap.hidden = false;
  }
  updatePageStrip();
}

function pageMetaText() {
  if (!state.file) return '';
  if (state.kind === 'pdf') {
    const dims = state.workingCanvas ? ` · ${state.workingCanvas.width}×${state.workingCanvas.height} px` : '';
    return `Page ${pad2(state.current + 1)} / ${pad2(state.numPages)}${dims}`;
  }
  const dims = state.workingCanvas ? `${state.workingCanvas.width}×${state.workingCanvas.height} px` : '';
  return `${formatBytes(state.file.size)}${dims ? ` · ${dims}` : ''}`;
}

function updatePageStrip() {
  if (state.kind !== 'pdf' || state.numPages < 2) {
    els.pageStrip.hidden = true;
    els.pageStrip.replaceChildren();
    return;
  }
  els.pageStrip.hidden = false;
  els.pageStrip.replaceChildren();
  const label = document.createElement('span');
  label.className = 'page-strip-label';
  label.textContent = 'Pages';
  els.pageStrip.append(label);

  for (let i = 0; i < state.numPages; i += 1) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page-btn';
    button.dataset.index = String(i);
    button.textContent = pad2(i + 1);
    button.setAttribute('aria-label', `Go to page ${i + 1}`);
    if (i === state.current) {
      button.classList.add('is-active');
      button.setAttribute('aria-current', 'page');
    }
    if (state.pageStates[i]?.result) button.classList.add('has-result');
    if (state.processing || state.loading) button.disabled = true;
    els.pageStrip.append(button);
  }
}

function updateReadAvailability() {
  const hasFile = Boolean(state.file) && state.numPages > 0;
  const busy = state.processing || state.loading;
  const hasResult = Boolean(state.pageStates[state.current]?.result);

  els.readBtn.disabled = !hasFile || busy;
  els.readAllBtn.hidden = !(state.kind === 'pdf' && state.numPages > 1);
  els.readAllBtn.disabled = !hasFile || busy;
  els.readAllBtn.textContent = state.pageStates.some((page) => page.result) ? 'Re-read all' : 'All pages';

  if (!hasFile) {
    els.readBtnLabel.textContent = 'Read document';
  } else if (state.kind === 'pdf') {
    els.readBtnLabel.textContent = hasResult ? 'Read again' : `Read page ${pad2(state.current + 1)}`;
  } else {
    els.readBtnLabel.textContent = hasResult ? 'Read again' : 'Read document';
  }

  [els.replaceBtn, els.removeBtn, els.rotateLeft, els.rotateRight, els.zoomIn, els.zoomOut, els.langTrigger, els.optionsTrigger].forEach((el) => {
    el.disabled = busy;
  });
  updatePageStrip();
}

function updateEmptyState() {
  if (state.processing) return;
  const hasResult = Boolean(state.pageStates[state.current]?.result);
  if (!hasResult) {
    els.emptyState.hidden = false;
    els.resultView.hidden = true;
    els.resultBadge.hidden = true;
  }

  const hasFile = Boolean(state.file) && state.numPages > 0;
  if (state.loading) {
    els.emptyTitle.textContent = 'Rendering the page…';
    els.emptyCopy.textContent = 'Preparing a local, high-resolution copy for the reader. This can take a moment for large PDFs.';
    els.emptySample.hidden = true;
  } else if (!hasFile) {
    els.emptyTitle.textContent = 'Your page, turned into text.';
    els.emptyCopy.textContent = 'Add an image or PDF to begin. The OCR engine runs right here — no uploads, no accounts, no waiting on a server.';
    els.emptySample.hidden = false;
  } else {
    els.emptyTitle.textContent = hasResult ? '' : 'Ready to read.';
    els.emptyCopy.textContent = state.kind === 'pdf'
      ? `Page ${pad2(state.current + 1)} is loaded. Hit read, or process all ${state.numPages} pages in sequence.`
      : 'Document loaded. Choose a language and hit read — the text and boxes appear here.';
    els.emptySample.hidden = true;
  }

  const langLabel = languageLabel(state.langs);
  els.stepLang.textContent = langLabel;
  els.stepDoc.textContent = state.loading ? 'Rendering' : hasFile ? 'Loaded' : 'Waiting';
  els.stepRead.textContent = hasFile ? 'Ready' : 'Waiting';
  els.stepDocLi.classList.toggle('is-done', hasFile);
  els.stepLangLi.classList.toggle('is-done', true);
  els.stepReadLi.classList.toggle('is-done', hasResult);
  if (hasResult) {
    els.stepRead.textContent = 'Done';
  }
}

function setStudioStatus(text) {
  els.studioStatusMon.textContent = text;
}

/* ---------------- File input ---------------- */

function detectKind(file) {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif|avif)$/.test(name)) return 'image';
  return null;
}

function handleIncomingFile(file, options = {}) {
  if (!file) return;
  if (state.processing) {
    toast('Stop the current read before adding another file.', 'error');
    return;
  }
  if (state.loading) {
    toast('Wait for the current document to finish loading.', 'error');
    return;
  }
  const kind = detectKind(file);
  if (!kind) {
    toast('Unsupported file. Use PDF, PNG, JPG, WEBP or BMP.');
    return;
  }
  if (kind === 'pdf' && file.size > MAX_PDF_BYTES) {
    toast('This PDF is larger than 120 MB. Try a smaller file.', 'error');
    return;
  }
  if (kind === 'image' && file.size > MAX_IMAGE_BYTES) {
    toast('This image is larger than 60 MB. Try a smaller file.', 'error');
    return;
  }
  loadFile(file, options);
}

async function loadFile(file, { scroll = false, autoRead = false } = {}) {
  if (state.processing) {
    toast('Stop the current read before adding another file.', 'error');
    return;
  }
  closeLangPicker();
  closeOptions();
  closeDownloadMenu();
  await clearDocument();

  state.file = file;
  state.kind = detectKind(file);
  state.loading = true;
  state.zoom = 1;
  state.current = 0;
  state.numPages = 0;
  state.pageStates = [];
  state.pageCache.clear();
  state.workingCanvas = null;
  state.currentResult = null;
  state.activeWord = null;

  els.fileName.textContent = file.name;
  els.fileMeta.textContent = 'Loading…';
  els.pageCanvas.width = 1;
  els.pageCanvas.height = 1;
  els.overlay.replaceChildren();
  els.canvasWrap.hidden = true;
  els.emptyState.hidden = false;
  els.resultView.hidden = true;
  els.processingView.hidden = true;
  els.resultBadge.hidden = true;
  updateDocChrome();
  updateEmptyState();
  updateReadAvailability();
  setStudioStatus('Preparing document · on-device');

  try {
    if (state.kind === 'image') {
      state.imageCanvas = await imageFileToCanvas(file);
      state.numPages = 1;
      state.pageStates = [{ rotation: 0, result: null }];
    } else {
      state.pdf = await loadPdfDocument(file);
      if (state.pdf.numPages > MAX_PAGES) {
        throw new Error(`This PDF has ${state.pdf.numPages} pages. The studio handles ${MAX_PAGES} pages at a time.`);
      }
      state.numPages = state.pdf.numPages;
      state.pageStates = Array.from({ length: state.numPages }, () => ({ rotation: 0, result: null }));
    }

    state.loading = false;
    els.dropzone.hidden = true;
    els.viewer.hidden = false;
    els.viewerLoading.hidden = false;
    els.canvasWrap.hidden = true;
    updateDocChrome();
    updateEmptyState();
    await showPage(0);
    setStudioStatus(`Document loaded · ${state.kind === 'pdf' ? `${state.numPages} page${state.numPages === 1 ? '' : 's'}` : 'image'}`);
    els.docHint.textContent = 'Nothing leaves this tab.';
    if (scroll) scrollToStudio();
    if (autoRead) await runOCR(false);
  } catch (error) {
    console.error('[load]', error);
    const message = error?.message || 'Could not read that file.';
    await clearDocument();
    toast(message, 'error');
    setStudioStatus('local-ocr idle · could not load document');
  } finally {
    state.loading = false;
    updateDocChrome();
    updateEmptyState();
    updateReadAvailability();
  }
}

async function imageFileToCanvas(file) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await loadImageElement(file);
  }

  const longest = Math.max(source.width, source.height);
  let scale = 1;
  if (longest > 2600) scale = 2600 / longest;
  else if (longest < 1000) scale = Math.min(2.5, 1600 / longest);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  if (typeof source.close === 'function') source.close();
  return canvas;
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This image format could not be decoded by your browser.'));
    };
    img.src = url;
  });
}

async function clearDocument() {
  const previousPdf = state.pdf;
  if (previousPdf?.destroy) {
    try { await previousPdf.destroy(); } catch { /* ignore */ }
  }
  state.renderToken += 1;
  state.file = null;
  state.kind = null;
  state.pdf = null;
  state.numPages = 0;
  state.current = 0;
  state.imageCanvas = null;
  state.pageStates = [];
  state.pageCache.clear();
  state.workingCanvas = null;
  state.currentResult = null;
  state.activeWord = null;
  state.zoom = 1;
  state.loading = false;
  state.processing = false;
  state.current = 0;

  els.pageCanvas.width = 1;
  els.pageCanvas.height = 1;
  els.overlay.replaceChildren();
  els.pageStrip.replaceChildren();
  els.pageStrip.hidden = true;
  els.resultView.hidden = true;
  els.processingView.hidden = true;
  els.resultBadge.hidden = true;
  els.emptyState.hidden = false;
  els.fileName.textContent = '';
  els.fileMeta.textContent = '';
  els.dropzone.hidden = false;
  els.viewer.hidden = true;
  els.viewerLoading.hidden = true;
  els.canvasWrap.hidden = false;
  updateDocChrome();
  updateEmptyState();
  updateReadAvailability();
  setStudioStatus('local-ocr idle · waiting for input');
}

async function getSourceCanvas(index) {
  if (state.kind === 'image') return state.imageCanvas;
  if (state.pageCache.has(index)) {
    const cached = state.pageCache.get(index);
    state.pageCache.delete(index);
    state.pageCache.set(index, cached);
    return cached;
  }
  const rendered = await renderPdfPage(state.pdf, index);
  state.pageCache.set(index, rendered);
  while (state.pageCache.size > 3) {
    const oldest = state.pageCache.keys().next().value;
    state.pageCache.delete(oldest);
  }
  return rendered;
}

function buildWorkingCanvas(source, rotation) {
  const quarter = rotation === 90 || rotation === 270;
  const canvas = document.createElement('canvas');
  canvas.width = quarter ? source.height : source.width;
  canvas.height = quarter ? source.width : source.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.enhance) {
    ctx.filter = 'grayscale(1) contrast(1.28) brightness(1.03)';
  }

  ctx.save();
  if (rotation === 90) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    ctx.translate(canvas.width, canvas.height);
    ctx.rotate(Math.PI);
  } else if (rotation === 270) {
    ctx.translate(0, canvas.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0);
  ctx.restore();
  return canvas;
}

async function getOcrCanvas(index) {
  const source = await getSourceCanvas(index);
  return buildWorkingCanvas(source, state.pageStates[index]?.rotation || 0);
}

async function showPage(index) {
  if (!state.file || !state.numPages) return;
  const next = Math.min(Math.max(index, 0), state.numPages - 1);
  state.current = next;
  state.activeWord = null;
  state.currentResult = state.pageStates[next]?.result || null;
  updatePageStrip();
  updateReadAvailability();
  const token = ++state.renderToken;
  els.viewerLoading.hidden = false;
  els.viewerLoading.textContent = 'Rendering page…';

  try {
    const source = await getSourceCanvas(next);
    if (token !== state.renderToken) return;
    const working = buildWorkingCanvas(source, state.pageStates[next]?.rotation || 0);
    state.workingCanvas = working;
    els.pageCanvas.width = working.width;
    els.pageCanvas.height = working.height;
    const ctx = els.pageCanvas.getContext('2d');
    ctx.clearRect(0, 0, working.width, working.height);
    ctx.drawImage(working, 0, 0);
    els.canvasWrap.hidden = false;
    els.viewerLoading.hidden = true;
    applyZoom();
    renderOverlay();
    updateDocChrome();
    renderOutput();
  } catch (error) {
    if (token !== state.renderToken) return;
    console.error('[page]', error);
    els.viewerLoading.hidden = true;
    toast(error?.message || 'Could not render this page.', 'error');
  }
}

function applyZoom() {
  if (!state.workingCanvas) return;
  const stage = els.canvasScroll;
  const style = getComputedStyle(stage);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const availableW = Math.max(80, stage.clientWidth - padX);
  const availableH = Math.max(80, stage.clientHeight - padY);
  const w = state.workingCanvas.width;
  const h = state.workingCanvas.height;
  const fit = Math.min(availableW / w, availableH / h);
  const displayW = Math.max(30, w * fit * state.zoom);
  const displayH = Math.max(30, h * fit * state.zoom);

  els.pageCanvas.style.width = `${displayW}px`;
  els.pageCanvas.style.height = `${displayH}px`;
  els.canvasWrap.style.width = `${displayW}px`;
  els.canvasWrap.style.height = `${displayH}px`;
  els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
}

function updateOverlayIcon() {
  const use = els.overlayToggle.querySelector('use');
  if (use) use.setAttribute('href', state.overlay ? '#i-eye' : '#i-eye-off');
}

function renderOverlay() {
  const result = state.currentResult;
  if (!state.overlay || !result) {
    els.overlay.replaceChildren();
    els.overlay.style.display = 'none';
    return;
  }
  els.overlay.style.display = 'block';
  els.overlay.setAttribute('viewBox', `0 0 ${result.width} ${result.height}`);
  els.overlay.setAttribute('preserveAspectRatio', 'none');
  const fragment = document.createDocumentFragment();

  result.lines.forEach((line, index) => {
    if (!line.bbox) return;
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const { x0, y0, x1, y1 } = line.bbox;
    rect.setAttribute('x', String(x0));
    rect.setAttribute('y', String(y0));
    rect.setAttribute('width', String(Math.max(1, x1 - x0)));
    rect.setAttribute('height', String(Math.max(1, y1 - y0)));
    rect.setAttribute('class', `line-box${line.confidence != null && line.confidence < 70 ? ' low' : ''}`);
    rect.dataset.line = String(index);
    fragment.append(rect);
  });

  if (state.activeWord?.bbox) {
    const hi = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const { x0, y0, x1, y1 } = state.activeWord.bbox;
    hi.setAttribute('x', String(x0));
    hi.setAttribute('y', String(y0));
    hi.setAttribute('width', String(Math.max(1, x1 - x0)));
    hi.setAttribute('height', String(Math.max(1, y1 - y0)));
    hi.setAttribute('class', 'word-hi');
    fragment.append(hi);
  }

  els.overlay.replaceChildren(fragment);
}

function scrollToStudio() {
  const top = els.studio.getBoundingClientRect().top + window.scrollY - 84;
  if (Math.abs(window.scrollY - top) > 120) {
    window.scrollTo({ top, behavior: 'smooth' });
  }
}

/* ---------------- File events ---------------- */

function bindFileEvents() {
  const openPicker = () => els.fileInput.click();
  els.heroChoose.addEventListener('click', openPicker);
  els.dropzone.addEventListener('click', openPicker);
  els.dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  });
  els.replaceBtn.addEventListener('click', openPicker);
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files?.[0];
    handleIncomingFile(file);
    els.fileInput.value = '';
  });

  els.removeBtn.addEventListener('click', async () => {
    if (state.processing) {
      toast('Stop the current read first.');
      return;
    }
    await clearDocument();
    toast('Document cleared from this tab.');
  });

  const sample = async () => {
    if (state.processing) {
      toast('Stop the current read before loading the sample.', 'error');
      return;
    }
    try {
      toast('Drawing a sample page locally…');
      const file = await createSampleFile();
      await loadFile(file, { scroll: true, autoRead: true });
    } catch (error) {
      console.error('[sample]', error);
      toast('Could not create the sample. Try uploading a file instead.', 'error');
    }
  };
  els.heroSample.addEventListener('click', sample);
  els.emptySample.addEventListener('click', sample);

  els.dropzone.addEventListener('dragenter', (event) => {
    event.preventDefault();
    els.dropzone.classList.add('is-dragging');
  });
  els.dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    els.dropzone.classList.add('is-dragging');
  });
  els.dropzone.addEventListener('dragleave', (event) => {
    if (!els.dropzone.contains(event.relatedTarget)) els.dropzone.classList.remove('is-dragging');
  });
  els.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    els.dropzone.classList.remove('is-dragging');
    const file = event.dataTransfer.files?.[0];
    handleIncomingFile(file, { scroll: true });
  });

  const viewerDragOver = (event) => {
    if (state.processing || !event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    els.viewer.classList.add('is-drop-target');
  };
  ['dragenter', 'dragover'].forEach((name) => els.viewer.addEventListener(name, viewerDragOver));
  els.viewer.addEventListener('dragleave', (event) => {
    if (!els.viewer.contains(event.relatedTarget)) els.viewer.classList.remove('is-drop-target');
  });
  els.viewer.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    els.viewer.classList.remove('is-drop-target');
    handleIncomingFile(event.dataTransfer.files[0], { scroll: false });
  });

  ['dragenter', 'dragover'].forEach((name) => {
    document.addEventListener(name, (event) => {
      if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
    });
  });
  document.addEventListener('drop', (event) => {
    if (event.defaultPrevented) return;
    if (els.dropzone.contains(event.target) || !event.dataTransfer?.files?.length) return;
    event.preventDefault();
    toast('Drop files onto the document panel.');
  });

  document.addEventListener('paste', (event) => {
    const items = Array.from(event.clipboardData?.items || []);
    const fileItem = items.find((item) => item.kind === 'file' && detectKind({ name: item.type, type: item.type }));
    const file = event.clipboardData?.files?.[0];
    if (file) {
      event.preventDefault();
      handleIncomingFile(file, { scroll: true });
    } else if (fileItem) {
      const pasted = fileItem.getAsFile();
      if (pasted) {
        event.preventDefault();
        handleIncomingFile(pasted, { scroll: true });
      }
    }
  });
}

/* ---------------- Main events ---------------- */

function bindEvents() {
  bindFileEvents();

  els.langTrigger.addEventListener('click', () => {
    if (state.processing) return;
    if (els.langPopover.hidden) openLangPicker();
    else closeLangPicker();
  });
  els.langClose.addEventListener('click', () => {
    closeLangPicker();
    els.langTrigger.focus();
  });
  els.langDone.addEventListener('click', () => {
    closeLangPicker();
    els.langTrigger.focus();
  });
  els.langSearch.addEventListener('input', () => renderLangList(els.langSearch.value));
  els.langList.addEventListener('change', onLangListChange);

  els.optionsTrigger.addEventListener('click', () => {
    if (state.processing) return;
    if (els.optionsPopover.hidden) openOptions();
    else closeOptions();
  });
  els.optionsClose.addEventListener('click', () => {
    closeOptions();
    els.optionsTrigger.focus();
  });
  document.querySelectorAll('input[name="psm"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      state.psm = input.value;
      els.psmLabel.textContent = PSM_LABELS[state.psm] || 'Auto layout';
      els.optionsTrigger.setAttribute('aria-label', `Page layout: ${PSM_LABELS[state.psm] || 'Auto layout'}`);
      saveSettings();
      if (state.pageStates[state.current]?.result) {
        toast('Page layout updated. Read again to apply it.');
      }
    });
  });
  els.enhanceToggle.addEventListener('change', async () => {
    state.enhance = els.enhanceToggle.checked;
    saveSettings();
    if (state.file && !state.loading && !state.processing) {
      await showPage(state.current);
      toast(state.enhance ? 'Enhancement on for the next read.' : 'Enhancement off.');
    }
  });

  els.overlayToggle.addEventListener('click', () => {
    state.overlay = !state.overlay;
    els.overlayToggle.setAttribute('aria-pressed', String(state.overlay));
    updateOverlayIcon();
    renderOverlay();
    saveSettings();
  });
  els.rotateLeft.addEventListener('click', () => rotatePage(-90));
  els.rotateRight.addEventListener('click', () => rotatePage(90));
  els.zoomIn.addEventListener('click', () => {
    state.zoom = Math.min(2.5, Math.round((state.zoom + 0.25) * 4) / 4);
    applyZoom();
  });
  els.zoomOut.addEventListener('click', () => {
    state.zoom = Math.max(0.5, Math.round((state.zoom - 0.25) * 4) / 4);
    applyZoom();
  });

  els.pageStrip.addEventListener('click', (event) => {
    const button = event.target.closest('.page-btn');
    if (!button || state.processing || state.loading) return;
    const index = Number(button.dataset.index);
    if (Number.isInteger(index) && index !== state.current) showPage(index);
  });

  els.tabs.forEach((tab) => {
    tab.addEventListener('click', () => setView(tab.dataset.view));
  });
  document.querySelector('.tabs')?.addEventListener('keydown', (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const activeIndex = Math.max(0, els.tabs.indexOf(document.activeElement));
    let nextIndex = activeIndex;
    if (event.key === 'ArrowLeft') nextIndex = (activeIndex - 1 + els.tabs.length) % els.tabs.length;
    if (event.key === 'ArrowRight') nextIndex = (activeIndex + 1) % els.tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = els.tabs.length - 1;
    const next = els.tabs[nextIndex];
    if (!next) return;
    setView(next.dataset.view);
    next.focus();
  });

  els.copyBtn.addEventListener('click', copyCurrentText);
  els.downloadBtn.addEventListener('click', () => {
    const opening = els.downloadMenu.hidden;
    els.downloadMenu.hidden = !opening;
    els.downloadBtn.setAttribute('aria-expanded', String(opening));
  });
  els.downloadMenu.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-format]');
    if (!button) return;
    downloadResult(button.dataset.format);
    closeDownloadMenu();
  });

  els.readBtn.addEventListener('click', () => runOCR(false));
  els.readAllBtn.addEventListener('click', () => runOCR(true));
  els.cancelBtn.addEventListener('click', cancelOCR);

  els.overlay.addEventListener('pointerover', onOverlayPointerOver);
  els.overlay.addEventListener('pointermove', onOverlayPointerMove);
  els.overlay.addEventListener('pointerout', onOverlayPointerOut);
  els.overlay.addEventListener('click', onOverlayClick);

  document.addEventListener('pointerdown', (event) => {
    if (!els.overlay.contains(event.target)) els.boxTip.hidden = true;
    if (!els.langPopover.hidden
      && !els.langPopover.contains(event.target)
      && !els.langTrigger.contains(event.target)) closeLangPicker();
    if (!els.optionsPopover.hidden
      && !els.optionsPopover.contains(event.target)
      && !els.optionsTrigger.contains(event.target)) closeOptions();
    if (!els.downloadMenu.hidden
      && !els.downloadMenu.contains(event.target)
      && !els.downloadBtn.contains(event.target)) closeDownloadMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const langWasOpen = !els.langPopover.hidden;
      const optionsWereOpen = !els.optionsPopover.hidden;
      closeLangPicker();
      closeOptions();
      closeDownloadMenu();
      els.boxTip.hidden = true;
      if (langWasOpen) els.langTrigger.focus();
      else if (optionsWereOpen) els.optionsTrigger.focus();
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!els.readBtn.disabled) runOCR(false);
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(applyZoom, 100);
  });
  window.addEventListener('scroll', () => {
    if (!els.boxTip.hidden) els.boxTip.hidden = true;
  }, { passive: true });
  els.canvasScroll.addEventListener('scroll', () => {
    if (!els.boxTip.hidden) els.boxTip.hidden = true;
  }, { passive: true });
}

async function rotatePage(delta) {
  if (!state.file || state.processing || state.loading) return;
  const pageState = state.pageStates[state.current];
  if (!pageState) return;
  pageState.rotation = (pageState.rotation + delta + 360) % 360;
  if (pageState.result) {
    pageState.result = null;
    toast('Page rotated — read again to align the boxes.');
  }
  await showPage(state.current);
  setStudioStatus(`Document loaded · page ${pad2(state.current + 1)} rotated`);
}

/* ---------------- Overlay interactions ---------------- */

function lineFromEvent(event) {
  const node = event.target.closest?.('.line-box');
  if (!node || !state.currentResult) return null;
  const index = Number(node.dataset.line);
  const line = state.currentResult.lines[index];
  return line ? { node, line } : null;
}

function onOverlayPointerOver(event) {
  const found = lineFromEvent(event);
  if (!found) return;
  showLineTip(event, found.line);
}

function onOverlayPointerMove(event) {
  if (!els.boxTip.hidden) positionTip(event);
}

function onOverlayPointerOut(event) {
  if (event.target.closest?.('.line-box')) els.boxTip.hidden = true;
}

async function onOverlayClick(event) {
  const found = lineFromEvent(event);
  if (!found?.line.text) return;
  els.boxTip.hidden = true;
  const ok = await writeClipboard(found.line.text);
  toast(ok ? 'Line copied to clipboard.' : 'Clipboard is blocked by the browser.', ok ? 'info' : 'error');
}

function showLineTip(event, line) {
  const confidence = line.confidence != null ? `${Math.round(line.confidence)}%` : '—';
  els.boxTip.textContent = `${line.text || 'Empty line'}  ·  ${confidence}`;
  els.boxTip.hidden = false;
  positionTip(event);
}

function positionTip(event) {
  const tip = els.boxTip;
  const rect = tip.getBoundingClientRect();
  let x = event.clientX + 14;
  let y = event.clientY + 16;
  if (x + rect.width > window.innerWidth - 12) x = event.clientX - rect.width - 14;
  if (y + rect.height > window.innerHeight - 12) y = event.clientY - rect.height - 14;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

/* ================= OCR + results ================= */

function clampPercent(value) {
  return Math.min(100, Math.max(0, Number(value) || 0));
}

function updateProgress(pct, { stage, title, copy } = {}) {
  lastProgressPct = clampPercent(pct);
  els.procBar.style.width = `${lastProgressPct}%`;
  els.procPercent.textContent = `${Math.round(lastProgressPct)}%`;
  if (stage) els.procStage.textContent = stage;
  if (title) els.procTitle.textContent = title;
  if (copy) els.procCopy.textContent = copy;
}

function handleOcrLog(message) {
  if (!state.processing) return;
  const status = String(message?.status || '');
  const fraction = Number.isFinite(message?.progress) ? message.progress : 0;
  let stage = 'WORKING';
  let title = 'Reading the page…';
  let copy = 'Segmenting lines and recognizing text on this device.';
  let fractionInPage = fraction;

  if (/loading tesseract core/i.test(status)) {
    stage = 'ENGINE';
    title = 'Loading the recognition engine…';
    copy = 'A one-time WebAssembly download. Your browser keeps it for next time.';
    fractionInPage = fraction * 0.22;
  } else if (/loading language/i.test(status)) {
    stage = 'LANGUAGE DATA';
    title = 'Loading language data…';
    copy = 'The language model is downloaded once and cached locally. Your document is not involved.';
    fractionInPage = 0.22 + fraction * 0.18;
  } else if (/initializing/i.test(status)) {
    stage = 'INITIALIZING';
    title = 'Preparing the reader…';
    copy = 'Warming up the local-ocr worker.';
    fractionInPage = 0.4;
  } else if (/recognizing/i.test(status)) {
    stage = 'RECOGNIZING';
    title = 'Reading the page…';
    copy = 'Finding lines, words and confidence values.';
    fractionInPage = 0.4 + fraction * 0.6;
  }

  const overall = state.progressBase + clampPercent(fractionInPage) * (state.progressSpan / 100);
  updateProgress(overall, { stage, title, copy });
}

function beginProcessingUI(indices) {
  els.emptyState.hidden = true;
  els.resultView.hidden = true;
  els.resultBadge.hidden = true;
  els.processingView.hidden = false;
  els.viewer.classList.add('is-scanning');
  els.scanbeam.hidden = false;
  els.cancelBtn.disabled = false;
  const pageCount = indices.length;
  els.procPage.textContent = pageCount > 1
    ? `${pageCount} pages queued`
    : `Page ${pad2(state.current + 1)} / ${pad2(state.numPages)}`;
  updateProgress(0, {
    stage: 'PREPARING',
    title: 'Waking the reader…',
    copy: 'Rendering a local copy and sending it to the recognition worker. The first run also loads the language model.',
  });
}

function finishProcessingUI() {
  els.scanbeam.hidden = true;
  els.viewer.classList.remove('is-scanning');
  els.processingView.hidden = true;
  els.cancelBtn.disabled = false;
}

async function runOCR(allPages = false) {
  if (!state.file || state.loading || state.processing) return;
  if (!window.Tesseract?.createWorker) {
    toast('The OCR engine is not ready. Check your connection and refresh.', 'error');
    return;
  }

  closeLangPicker();
  closeOptions();
  closeDownloadMenu();

  const indices = allPages && state.kind === 'pdf'
    ? Array.from({ length: state.numPages }, (_, index) => index)
    : [state.current];
  const languages = [...state.langs];
  const psm = state.psm;
  const token = ++state.runToken;
  const controller = new AbortController();
  state.ocrAbort = controller;

  state.processing = true;
  state.abort = false;
  state.jobStart = performance.now();
  state.progressBase = 0;
  state.progressSpan = 100;
  lastProgressPct = 0;
  beginProcessingUI(indices);
  updateReadAvailability();
  setStudioStatus(`Reading · ${indices.length > 1 ? `${indices.length} pages` : `page ${pad2(state.current + 1)}`}`);

  let completed = 0;
  const cancelled = () => state.abort || controller.signal.aborted || state.runToken !== token;
  try {
    for (let order = 0; order < indices.length; order += 1) {
      if (cancelled()) break;
      const index = indices[order];
      state.progressBase = (order / indices.length) * 100;
      state.progressSpan = 100 / indices.length;
      els.procPage.textContent = indices.length > 1
        ? `Page ${pad2(index + 1)} / ${pad2(state.numPages)} · ${order + 1} of ${indices.length}`
        : `Page ${pad2(index + 1)} / ${pad2(state.numPages)}`;
      updateProgress(state.progressBase, {
        stage: 'PREPARING',
        title: `Preparing page ${pad2(index + 1)}…`,
        copy: 'Rendering the page locally at reading resolution.',
      });

      const canvas = await getOcrCanvas(index);
      if (cancelled()) break;

      const result = await recognizeCanvas(canvas, { languages, psm, signal: controller.signal });
      if (cancelled()) break;

      state.pageStates[index].result = result;
      state.activeWord = null;
      completed += 1;
      updateProgress(state.progressBase + state.progressSpan, {
        stage: 'PAGE COMPLETE',
        title: `Page ${pad2(index + 1)} read.`,
        copy: 'Recognition finished locally.',
      });
      updatePageStrip();
      setStudioStatus(`Reading · ${completed} of ${indices.length} ${indices.length === 1 ? 'page' : 'pages'} done`);
    }

    if (!cancelled()) {
      const seconds = formatTime(performance.now() - state.jobStart);
      const lastResult = state.pageStates[indices[0]]?.result;
      const summaryResult = state.pageStates[state.current]?.result || lastResult;
      if (completed > 0) {
        toast(`Read ${completed === 1 ? 'page' : `${completed} pages`} in ${seconds}.`);
        const confidence = summaryResult?.confidence != null ? ` · ${Math.round(summaryResult.confidence)}% confidence` : '';
        setStudioStatus(`Read complete${confidence}`);
      }
    }
  } catch (error) {
    if (!cancelled()) {
      console.error('[ocr]', error);
      updateProgress(lastProgressPct, {
        stage: 'STOPPED',
        title: 'The reader stopped.',
        copy: 'Please try again. If this page is very large, reduce its size or read one page at a time.',
      });
      toast(friendlyOcrError(error), 'error');
      setStudioStatus('local-ocr idle · last read failed');
      terminateOcrWorker().catch(() => {
        /* rebuild the worker on the next attempt */
      });
    }
  } finally {
    if (state.runToken !== token) return;
    state.processing = false;
    state.abort = false;
    state.ocrAbort = null;
    state.progressBase = 0;
    state.progressSpan = 1;
    finishProcessingUI();
    updateReadAvailability();
    if (state.file) await showPage(state.current);
  }
}

function friendlyOcrError(error) {
  const message = String(error?.message || '');
  if (/network|fetch|failed to load|loading/i.test(message)) {
    return 'Could not load the OCR model. Check your connection and try again.';
  }
  if (message && message.length < 180) return message;
  return 'The OCR read failed. Try a smaller page or another language.';
}

async function cancelOCR() {
  if (!state.processing) return;
  state.abort = true;
  state.runToken += 1;
  state.ocrAbort?.abort();
  state.ocrAbort = null;
  els.cancelBtn.disabled = true;
  state.processing = false;
  finishProcessingUI();
  updateReadAvailability();
  setStudioStatus('local-ocr idle · reading stopped');
  toast('Reading stopped. Partial results are kept.');
  if (state.file) await showPage(state.current);
  terminateOcrWorker().catch(() => {
    /* a stuck worker should never trap the UI */
  });
}

function formatTime(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
}

function confidenceClass(confidence) {
  if (confidence == null) return '';
  if (confidence >= 85) return 'is-good';
  if (confidence >= 65) return 'is-mid';
  return 'is-low';
}

function renderOutput() {
  if (state.processing) return;
  const result = state.pageStates[state.current]?.result || null;
  state.currentResult = result;
  renderOverlay();

  if (!result) {
    els.emptyState.hidden = false;
    els.resultView.hidden = true;
    els.resultBadge.hidden = true;
    updateEmptyState();
    updateReadAvailability();
    return;
  }

  els.emptyState.hidden = true;
  els.resultView.hidden = false;
  renderResult(result);
  updateReadAvailability();
}

function renderResult(result) {
  const confidence = result.confidence;
  els.statConfidence.textContent = confidence != null ? `${Math.round(confidence)}%` : '—';
  els.statConfidence.classList.remove('is-good', 'is-mid', 'is-low');
  const cls = confidenceClass(confidence);
  if (cls) els.statConfidence.classList.add(cls);
  els.confBar.style.width = `${confidence != null ? clampPercent(confidence) : 0}%`;
  els.confBar.style.background = confidence == null
    ? 'var(--line-2)'
    : confidence >= 85 ? 'var(--green)' : confidence >= 65 ? 'var(--amber)' : 'var(--red)';

  els.statTime.textContent = formatTime(result.ms);
  els.statPage.textContent = state.kind === 'pdf'
    ? `Page ${pad2(state.current + 1)} / ${pad2(state.numPages)}`
    : 'Single image';
  els.statWords.textContent = result.words.length.toLocaleString('en-US');
  els.statLines.textContent = `${result.lines.length} line${result.lines.length === 1 ? '' : 's'}`;
  els.statLang.textContent = languageLabel(result.languages || state.langs);
  els.statLang.title = (result.languages || []).map(languageName).join(' + ');

  els.resultBadge.hidden = false;
  els.resultBadge.textContent = `${state.kind === 'pdf' ? `PAGE ${pad2(state.current + 1)} · ` : ''}${confidence != null ? `${Math.round(confidence)}% conf.` : 'read'}`;
  els.resultBadge.classList.toggle('badge-warn', confidence != null && confidence < 70);

  const text = (result.text || '').trim();
  if (text) {
    els.textPane.textContent = text;
    els.textPane.classList.remove('is-empty');
  } else {
    els.textPane.textContent = 'No text was detected on this page. Try enhancing the scan, rotating it, or selecting a different language.';
    els.textPane.classList.add('is-empty');
  }

  els.tabWordsCount.textContent = result.words.length ? `(${result.words.length.toLocaleString('en-US')})` : '';
  if (state.wordsFor !== result) {
    els.wordsPane.replaceChildren();
    state.wordsFor = null;
  }
  if (state.jsonFor !== result) {
    els.jsonPane.textContent = '';
    state.jsonFor = null;
  }
  els.resultFootLeft.textContent = `Tesseract.js · ${result.words.length.toLocaleString('en-US')} words · ${formatTime(result.ms)}`;

  state.currentResult = result;
  setView(state.view);
}

function setView(view) {
  if (!['text', 'words', 'json'].includes(view)) return;
  state.view = view;
  for (const tab of els.tabs) {
    const active = tab.dataset.view === view;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  els.textPane.hidden = view !== 'text';
  els.wordsPane.hidden = view !== 'words';
  els.jsonPane.hidden = view !== 'json';

  const result = state.currentResult;
  if (!result) return;
  if (view === 'words' && state.wordsFor !== result) renderWords(result);
  if (view === 'json' && state.jsonFor !== result) renderJson(result);
}

function renderWords(result) {
  state.wordsFor = result;
  els.wordsPane.replaceChildren();
  if (!result.words.length) {
    const empty = document.createElement('p');
    empty.className = 'words-empty';
    empty.textContent = 'No word geometry returned for this page.';
    els.wordsPane.append(empty);
    return;
  }

  const table = document.createElement('table');
  table.className = 'words-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['#', 'Word', 'Conf.'].forEach((label) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    headRow.append(th);
  });
  thead.append(headRow);
  const tbody = document.createElement('tbody');
  const limit = Math.min(result.words.length, 1200);
  for (let i = 0; i < limit; i += 1) {
    const word = result.words[i];
    const tr = document.createElement('tr');
    tr.dataset.word = String(i);
    tr.title = 'Click to highlight this word on the page';

    const numCell = document.createElement('td');
    numCell.className = 'idx-cell';
    numCell.textContent = String(i + 1);

    const wordCell = document.createElement('td');
    wordCell.className = 'word-cell';
    wordCell.textContent = word.text;

    const confCell = document.createElement('td');
    confCell.className = 'conf-cell';
    const chip = document.createElement('span');
    const conf = word.confidence;
    chip.className = `conf-chip${conf != null && conf < 70 ? ' low' : conf != null && conf < 85 ? ' mid' : ''}`;
    chip.style.setProperty('--c', `${conf != null ? clampPercent(conf) : 0}%`);
    chip.append(document.createTextNode(conf != null ? String(Math.round(conf)) : '—'));
    const bar = document.createElement('i');
    chip.append(bar);
    confCell.append(chip);

    tr.append(numCell, wordCell, confCell);
    tbody.append(tr);
  }
  table.append(thead, tbody);
  els.wordsPane.append(table);

  if (result.words.length > limit) {
    const note = document.createElement('p');
    note.className = 'words-empty';
    note.textContent = `Showing the first ${limit.toLocaleString('en-US')} of ${result.words.length.toLocaleString('en-US')} words. Download JSON for the full list.`;
    els.wordsPane.append(note);
  }
}

function onWordRowClick(event) {
  const row = event.target.closest('tr[data-word]');
  if (!row || !state.currentResult) return;
  const index = Number(row.dataset.word);
  const word = state.currentResult.words[index];
  if (!word?.bbox) return;

  els.wordsPane.querySelectorAll('tr.is-active').forEach((active) => active.classList.remove('is-active'));
  row.classList.add('is-active');
  state.activeWord = word;
  renderOverlay();
}

function compactBBox(bbox) {
  if (!bbox) return null;
  return {
    x0: Math.round(bbox.x0),
    y0: Math.round(bbox.y0),
    x1: Math.round(bbox.x1),
    y1: Math.round(bbox.y1),
  };
}

function roundConfidence(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

function serializePage(result, index) {
  return {
    page: index + 1,
    width: result.width,
    height: result.height,
    confidence: roundConfidence(result.confidence),
    languages: result.languages,
    psm: Number(result.psm),
    milliseconds: Math.round(result.ms),
    text: result.text,
    lines: result.lines.map((line, lineIndex) => ({
      line: lineIndex + 1,
      text: line.text,
      confidence: roundConfidence(line.confidence),
      bbox: compactBBox(line.bbox),
    })),
    words: result.words.map((word) => ({
      text: word.text,
      confidence: roundConfidence(word.confidence),
      line: Number.isInteger(word.line) ? word.line + 1 : null,
      bbox: compactBBox(word.bbox),
    })),
  };
}

function renderJson(result) {
  state.jsonFor = result;
  const payload = {
    document: {
      name: state.file?.name || 'document',
      kind: state.kind,
      pages: state.numPages,
    },
    engine: 'Tesseract.js (WebAssembly)',
    page: serializePage(result, state.current),
  };
  els.jsonPane.textContent = JSON.stringify(payload, null, 2);
}

function processedPages() {
  return state.pageStates
    .map((pageState, index) => (pageState.result ? { index, result: pageState.result } : null))
    .filter(Boolean);
}

function docBaseName() {
  const name = state.file?.name || 'local-ocr';
  return name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'local-ocr';
}

async function copyCurrentText() {
  const text = state.currentResult?.text?.trim();
  if (!text) {
    toast('There is no text to copy yet.', 'error');
    return;
  }
  const ok = await writeClipboard(text);
  toast(ok ? 'Text copied to clipboard.' : 'Clipboard is blocked by the browser.', ok ? 'info' : 'error');
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function buildExport(format) {
  const base = docBaseName();
  const processed = processedPages();
  if (!processed.length) return null;

  if (format === 'json') {
    return {
      filename: `${base}-ocr.json`,
      mime: 'application/json',
      text: JSON.stringify({
        document: {
          name: state.file?.name || 'document',
          kind: state.kind,
          pages: state.numPages,
          processedPages: processed.map(({ index }) => index + 1),
        },
        engine: 'Tesseract.js (WebAssembly)',
        exportedAt: new Date().toISOString(),
        pages: processed.map(({ result, index }) => serializePage(result, index)),
      }, null, 2),
    };
  }

  if (format === 'md') {
    const sections = processed.map(({ result, index }) => {
      const heading = state.kind === 'pdf' ? `## Page ${index + 1}\n\n` : '';
      return `${heading}${(result.text || '').trim()}`;
    });
    return {
      filename: `${base}-ocr.md`,
      mime: 'text/markdown',
      text: `# ${state.file?.name || 'Document'}\n\n> OCR output · Tesseract.js · read locally in the browser\n\n${sections.join('\n\n---\n\n')}\n`,
    };
  }

  const sections = processed.map(({ result, index }) => {
    if (state.kind !== 'pdf' || processed.length === 1) return (result.text || '').trim();
    return `===== Page ${index + 1} =====\n\n${(result.text || '').trim()}`;
  });
  return {
    filename: `${base}-ocr.txt`,
    mime: 'text/plain',
    text: `${sections.join('\n\n')}\n`,
  };
}

function downloadResult(format) {
  const payload = buildExport(format);
  if (!payload) {
    toast('Read a page first.', 'error');
    return;
  }
  const blob = new Blob([payload.text], { type: `${payload.mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = payload.filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`Downloaded ${payload.filename}.`);
}

/* ---------------- Start ---------------- */

setOcrLogger(handleOcrLog);
setOcrErrorHandler((error) => {
  if (state.processing) console.error('[ocr-worker]', error);
});
els.wordsPane.addEventListener('click', onWordRowClick);

init();

