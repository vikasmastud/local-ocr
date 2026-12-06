const W = 1240;
const H = 1754;

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 99) {
  const words = text.split(/\s+/);
  let line = '';
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lineHeight;
      lines += 1;
      if (lines >= maxLines) return y;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function spacedText(ctx, text, x, y, spacing) {
  let cursor = x;
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacing;
  }
  return cursor;
}

export async function createSampleFile() {
  if (document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* fonts are optional */ }
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Paper
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, W, H);

  // Fine paper grain
  ctx.save();
  ctx.globalAlpha = 0.045;
  ctx.fillStyle = '#1a1812';
  for (let i = 0; i < 2600; i += 1) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();

  const margin = 96;
  const contentWidth = W - margin * 2;
  let y = 88;

  // Top rule
  ctx.strokeStyle = '#151513';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, y);
  ctx.lineTo(W - margin, y);
  ctx.stroke();

  // Masthead
  ctx.fillStyle = '#151513';
  ctx.font = '500 20px "IBM Plex Mono", monospace';
  spacedText(ctx, 'LOCAL-OCR / WEB OCR', margin, y + 42, 2.4);

  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#746f62';
  ctx.textAlign = 'right';
  ctx.fillText('FIELD NOTE  /  001', W - margin, y + 41);
  ctx.textAlign = 'left';

  y += 104;

  // Kicker
  ctx.fillStyle = '#df4a21';
  ctx.font = '500 17px "IBM Plex Mono", monospace';
  spacedText(ctx, 'A SAMPLE PAGE FOR THE LOCAL-OCR STUDIO', margin, y, 2);

  // Title
  y += 82;
  ctx.fillStyle = '#151513';
  ctx.font = '400 96px "Instrument Serif", Georgia, serif';
  ctx.fillText('Reading,', margin - 3, y);
  y += 86;
  ctx.fillStyle = '#df4a21';
  ctx.font = 'italic 400 96px "Instrument Serif", Georgia, serif';
  ctx.fillText('without sending.', margin - 3, y);

  // Meta line
  y += 52;
  ctx.strokeStyle = '#d8d1c1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(margin, y);
  ctx.lineTo(W - margin, y);
  ctx.stroke();

  ctx.fillStyle = '#746f62';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.fillText('PREPARED IN YOUR BROWSER', margin, y + 30);
  ctx.textAlign = 'right';
  ctx.fillText('100% ON-DEVICE / NO UPLOAD', W - margin, y + 30);
  ctx.textAlign = 'left';

  y += 84;

  // Body
  ctx.fillStyle = '#2f2d27';
  ctx.font = '400 27px "Inter", Helvetica, Arial, sans-serif';
  const bodyLead = 'A document is a private thing. Passport scans, medical letters and signed contracts should not need a round trip to a data centre just to become readable text.';
  y = wrapText(ctx, bodyLead, margin, y, contentWidth, 41);

  y += 30;

  // Section label
  ctx.fillStyle = '#df4a21';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  spacedText(ctx, '01 — THE PREMISE', margin, y, 2);
  y += 42;

  ctx.fillStyle = '#2f2d27';
  ctx.font = '400 27px "Inter", Helvetica, Arial, sans-serif';
  y = wrapText(
    ctx,
    'This page was drawn with a canvas inside your browser, then handed to the same local recognition engine that reads your own files. Nothing in this sample, and nothing in your uploads, is sent anywhere.',
    margin, y, contentWidth, 41,
  );

  y += 42;

  // Pull quote
  ctx.strokeStyle = '#df4a21';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(margin, y - 4);
  ctx.lineTo(margin, y + 96);
  ctx.stroke();

  ctx.fillStyle = '#151513';
  ctx.font = 'italic 400 38px "Instrument Serif", Georgia, serif';
  ctx.fillText('“The best place to read a private page', margin + 30, y + 28);
  ctx.fillText('is the device it is already on.”', margin + 30, y + 76);

  y += 146;

  // Check list
  const items = [
    'No file uploads — the page is read from local memory.',
    'No accounts, no retention, no content analytics.',
    'Offline after the engine and language model are cached.',
  ];
  ctx.font = '400 24px "Inter", Helvetica, Arial, sans-serif';
  for (const item of items) {
    ctx.strokeStyle = '#2f7450';
    ctx.lineWidth = 2;
    ctx.strokeRect(margin, y - 17, 22, 22);
    ctx.beginPath();
    ctx.moveTo(margin + 5, y - 6);
    ctx.lineTo(margin + 10, y - 1);
    ctx.lineTo(margin + 18, y - 13);
    ctx.stroke();

    ctx.fillStyle = '#2f2d27';
    ctx.fillText(item, margin + 38, y);
    y += 46;
  }

  y += 22;
  ctx.strokeStyle = '#d8d1c1';
  ctx.beginPath();
  ctx.moveTo(margin, y);
  ctx.lineTo(W - margin, y);
  ctx.stroke();

  // Footer
  y += 32;
  ctx.fillStyle = '#746f62';
  ctx.font = '400 14px "IBM Plex Mono", monospace';
  ctx.fillText('LOCAL-OCR / TESSERACT + WASM', margin, y);
  ctx.textAlign = 'right';
  ctx.fillText('PAGE 01 / 01', W - margin, y);
  ctx.textAlign = 'left';

  // Crop marks
  ctx.strokeStyle = 'rgba(21,21,19,.24)';
  ctx.lineWidth = 1;
  const cm = 28;
  const off = 34;
  ctx.beginPath();
  ctx.moveTo(off, off); ctx.lineTo(off + cm, off);
  ctx.moveTo(off, off); ctx.lineTo(off, off + cm);
  ctx.moveTo(W - off, off); ctx.lineTo(W - off - cm, off);
  ctx.moveTo(W - off, off); ctx.lineTo(W - off, off + cm);
  ctx.moveTo(off, H - off); ctx.lineTo(off + cm, H - off);
  ctx.moveTo(off, H - off); ctx.lineTo(off, H - off - cm);
  ctx.moveTo(W - off, H - off); ctx.lineTo(W - off - cm, H - off);
  ctx.moveTo(W - off, H - off); ctx.lineTo(W - off, H - off - cm);
  ctx.stroke();

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Could not draw the sample.'))), 'image/png');
  });

  return new File([blob], 'local-ocr-field-note.png', { type: 'image/png' });
}
