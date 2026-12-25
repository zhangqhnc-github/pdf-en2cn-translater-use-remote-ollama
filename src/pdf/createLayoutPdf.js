import {
  degrees, rgb, pushGraphicsState, popGraphicsState, setTextRenderingMode,
  TextRenderingMode, setLineWidth, setStrokingRgbColor,
} from 'pdf-lib';
import { wrapText } from './layoutText.js';
import { renderPageBackground } from './renderPageBackground.js';
import { AppError } from '../../shared/contracts.js';

function fitText(text, block, font) {
  const measure = fontSize => {
    const ascent = font.heightAtSize(fontSize, { descender: false });
    const descent = font.heightAtSize(fontSize) - ascent;
    const baselineOffset = Math.max(Math.min(block.baseline - block.y, fontSize), ascent - block.y);
    const lineHeight = fontSize * 1.2;
    const capacity = Math.max(0, Math.floor((block.height - baselineOffset - descent) / lineHeight) + 1);
    try {
      const lines = wrapText(text, { font, fontSize, maxWidth: block.width });
      return { lines, fontSize, baselineOffset, lineHeight, capacity };
    } catch (error) {
      if (error.code !== 'LAYOUT') throw error;
      return { lines: text.split('\n'), fontSize, baselineOffset, lineHeight, capacity: 0 };
    }
  };
  const originalSize = Math.max(8, block.fontSize);
  const original = measure(originalSize);
  if (original.lines.length <= original.capacity) return original;
  let best = measure(8);
  if (best.lines.length > best.capacity) return best;
  let low = 8;
  let high = originalSize;
  for (let attempt = 0; attempt < 6; attempt++) {
    const middle = (low + high) / 2;
    const candidate = measure(middle);
    if (candidate.lines.length <= candidate.capacity) { low = middle; best = candidate; }
    else high = middle;
  }
  return best;
}

function drawLine(page, text, { font, fontSize, x, y, color, bold, italic }) {
  if (!text) return;
  const ink = color.map(value => Math.max(0, Math.min(1, value)));
  page.pushOperators(pushGraphicsState(),
    setTextRenderingMode(bold ? TextRenderingMode.FillAndOutline : TextRenderingMode.Fill),
    setLineWidth(fontSize * .02), setStrokingRgbColor(ink[0], ink[1], ink[2]));
  page.drawText(text, { x, y, font, size: fontSize, color: rgb(ink[0], ink[1], ink[2]),
    xSkew: degrees(italic ? 10 : 0) });
  page.pushOperators(popGraphicsState());
}

export async function createLayoutPdf({
  pdf, font, labelFont, pages, translations, expected, sourceDocument,
  signal, onProgress, canvasFactory,
}) {
  const translated = new Map(translations.map(item => [item.id, item]));
  /** @type {import('../../shared/contracts.js').OutputPdf['pageRanges']} */
  const pageRanges = {};
  const warnings = [];
  for (const source of pages) {
    signal?.throwIfAborted();
    const { width, height } = source.layout;
    const first = pdf.getPageCount() + 1;
    const background = await renderPageBackground(sourceDocument, source.sourcePage, { signal, canvasFactory });
    const image = await pdf.embedPng(background.bytes);
    const page = pdf.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
    const overflow = [];
    for (let blockIndex = 0; blockIndex < (source.blocks?.length || 0); blockIndex++) {
      signal?.throwIfAborted();
      const block = source.blocks[blockIndex];
      const text = expected.filter(chunk => chunk.sourcePage === source.sourcePage && chunk.blockIndex === blockIndex)
        .map(chunk => translated.get(chunk.id).text).join('\n');
      if (Math.abs(block.rotation) > 1 || block.width < 8 || block.height < 8) {
        overflow.push({ text, blockIndex });
        continue;
      }
      const fit = fitText(text, block, font);
      const visible = fit.lines.slice(0, fit.capacity);
      for (let line = 0; line < visible.length; line++) {
        drawLine(page, visible[line], { ...block, font, fontSize: fit.fontSize, x: block.x,
          y: height - block.y - fit.baselineOffset - line * fit.lineHeight });
      }
      if (fit.lines.length > visible.length) {
        overflow.push({ text: fit.lines.slice(visible.length).join('\n'), blockIndex });
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (overflow.length) {
      warnings.push(`Source page ${source.sourcePage}: extra text is preserved on continuation pages.`);
      const margin = Math.min(36, width / 8, height / 8);
      let continuation;
      let y = 0;
      let part = 0;
      for (const item of overflow) {
        const style = source.blocks[item.blockIndex];
        const fontSize = Math.min(18, Math.max(12, style.fontSize));
        const descent = font.heightAtSize(fontSize) - font.heightAtSize(fontSize, { descender: false });
        if (height - margin - 30 < margin + descent) {
          throw new AppError('LAYOUT', `Source page ${source.sourcePage} is too small for readable continuation text.`);
        }
        const lines = wrapText(item.text, { font, fontSize, maxWidth: width - margin * 2 });
        for (const line of lines) {
          signal?.throwIfAborted();
          if (!continuation || y < margin + descent) {
            continuation = pdf.addPage([width, height]);
            part++;
            continuation.drawText(`Source page ${source.sourcePage} | Chinese continuation ${part}`, {
              x: margin, y: height - margin, size: 9, font: labelFont,
            });
            y = height - margin - 30;
            await new Promise(resolve => setTimeout(resolve, 0));
          }
          drawLine(continuation, line, { ...style, font, fontSize, x: margin, y });
          y -= fontSize * 1.3;
        }
        y -= 16;
      }
    }
    pageRanges[source.sourcePage] = { first, last: pdf.getPageCount() };
    onProgress({ phase: 'generating', sourcePage: source.sourcePage,
      completedChunks: translations.length, totalChunks: expected.length });
  }
  signal?.throwIfAborted();
  const bytes = await pdf.save();
  signal?.throwIfAborted();
  return { bytes, pageRanges, warnings };
}
