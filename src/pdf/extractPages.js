import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractLayout } from './extractLayout.js';

const paintOps = new Set(Object.entries(OPS)
  .filter(([name]) => /^(paint|fill|eoFill|stroke|closeStroke|shadingFill|constructPath)/.test(name))
  .map(([, value]) => value));

/** @returns {item is import('pdfjs-dist/types/src/display/api').TextItem} */
function hasText(item) {
  return 'str' in item && !!item.str.trim();
}

function paragraphsFrom(items) {
  const lines = [];
  for (const item of [...items].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
    const y = item.transform[5];
    let line = lines.find(row => Math.abs(row.y - y) < Math.max(2, item.height * .45));
    if (!line) {
      line = { y, height: item.height || 12, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }
  const paragraphs = [];
  let previous;
  for (const line of lines.sort((a, b) => b.y - a.y)) {
    let text = '';
    let end = null;
    for (const item of line.items.sort((a, b) => a.transform[4] - b.transform[4])) {
      if (end !== null && item.transform[4] - end > line.height * .15 && !text.endsWith(' ')) text += ' ';
      text += item.str;
      end = item.transform[4] + item.width;
    }
    text = text.trim();
    if (!text) continue;
    if (previous && previous.y - line.y < Math.max(previous.height, line.height) * 1.5) {
      paragraphs[paragraphs.length - 1] += ` ${text}`;
    } else paragraphs.push(text);
    previous = line;
  }
  return paragraphs;
}

/**
 * @param {import('pdfjs-dist').PDFDocumentProxy} document
 * @param {{signal?: AbortSignal, onProgress?: (progress: import('../../shared/contracts.js').Progress) => void}} options
 * @returns {Promise<import('../../shared/contracts.js').SourcePage[]>}
 */
export async function extractPages(document, { signal = undefined, onProgress = () => {} } = {}) {
  /** @type {import('../../shared/contracts.js').SourcePage[]} */
  const pages = [];
  for (let sourcePage = 1; sourcePage <= document.numPages; sourcePage++) {
    signal?.throwIfAborted();
    const page = await document.getPage(sourcePage);
    const content = await page.getTextContent();
    signal?.throwIfAborted();
    const items = content.items.filter(hasText);
    const viewport = page.getViewport({ scale: 1 });
    const operators = await page.getOperatorList();
    signal?.throwIfAborted();
    const blocks = extractLayout(items, viewport, operators, page.commonObjs);
    const midpoint = viewport.width / 2;
    const left = items.filter(item => item.transform[4] < midpoint);
    const right = items.filter(item => item.transform[4] >= midpoint);
    const columns = left.length > 0 && right.length > 0 &&
      left.every(item => item.transform[4] + item.width < midpoint - 16);
    const paragraphs = columns
      ? [...paragraphsFrom(left), ...paragraphsFrom(right)]
      : paragraphsFrom(items);
    /** @type {import('../../shared/contracts.js').SourcePage['kind']} */
    let kind = 'text';
    if (!paragraphs.length) {
      kind = operators.fnArray.some(op => paintOps.has(op)) ? 'needs-ocr' : 'blank';
    }
    const warnings = [];
    if (columns) warnings.push('Column and table text positioning is approximate; review the translated layout.');
    if (blocks.some(block => Math.abs(block.rotation) > 1)) {
      warnings.push('Rotated or vertical text is translated on a continuation page.');
    }
    if (operators.fnArray.some((op, index) => op === OPS.setTextRenderingMode &&
        operators.argsArray[index]?.[0] >= 4)) {
      warnings.push('Artwork using text clipping may differ from the original.');
    }
    pages.push({
      sourcePage, kind, paragraphs, blocks, layout: { width: viewport.width, height: viewport.height }, warnings,
    });
    onProgress({ phase: 'extracting', sourcePage, completedChunks: 0, totalChunks: 0 });
    page.cleanup();
  }
  return pages;
}
