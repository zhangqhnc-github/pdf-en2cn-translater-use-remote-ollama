import { AppError, MAX_CHUNK_POINTS } from '../../shared/contracts.js';

/**
 * @param {import('../../shared/contracts.js').SourcePage[]} pages
 * @returns {import('../../shared/contracts.js').Chunk[]}
 */
export function chunkPages(pages, { maxCodePoints = MAX_CHUNK_POINTS } = {}) {
  if (!Number.isInteger(maxCodePoints) || maxCodePoints < 1 || maxCodePoints > MAX_CHUNK_POINTS) {
    throw new AppError('INVALID_CHUNK_SIZE', 'Invalid text chunk size.');
  }
  const unsupported = pages.filter(page => page.kind === 'needs-ocr');
  if (unsupported.length) throw new AppError('OCR_REQUIRED', `OCR is required for source page(s) ${unsupported.map(page => page.sourcePage).join(', ')}. Image-only PDFs are not supported.`);
  const chunks = [];
  for (const page of pages) {
    let index = 0;
    const texts = page.blocks?.length ? page.blocks.map(block => block.text) : [page.paragraphs.join('\n\n')];
    for (let blockIndex = 0; blockIndex < texts.length; blockIndex++) {
      const points = [...texts[blockIndex]];
      let start = 0;
      while (start < points.length) {
        let end = Math.min(points.length, start + maxCodePoints);
        if (end < points.length) {
          for (let candidate = end; candidate > start + maxCodePoints * .4; candidate--) {
            if (points[candidate - 1] === '\n' ||
                /[.!?]/.test(points[candidate - 2] || '') && /\s/.test(points[candidate - 1])) {
              end = candidate;
              break;
            }
          }
        }
        chunks.push({ id: `${page.sourcePage}:${index}`, sourcePage: page.sourcePage, index,
          ...(page.blocks?.length ? { blockIndex } : {}), text: points.slice(start, end).join('') });
        start = end;
        index++;
      }
    }
  }
  return chunks;
}
