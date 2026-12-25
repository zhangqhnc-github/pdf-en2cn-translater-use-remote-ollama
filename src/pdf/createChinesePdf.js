import { PDFDocument, PageSizes, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { AppError } from '../../shared/contracts.js';
import { chunkPages } from './chunkPages.js';
import { wrapText } from './layoutText.js';
import { createLayoutPdf } from './createLayoutPdf.js';

/**
 * @param {{pages: import('../../shared/contracts.js').SourcePage[], translations: import('../../shared/contracts.js').Translation[], fontBytes: Uint8Array, signal?: AbortSignal, onProgress?: (progress: import('../../shared/contracts.js').Progress) => void, sourceDocument?: import('pdfjs-dist').PDFDocumentProxy, canvasFactory?: (width: number, height: number) => HTMLCanvasElement}} options
 * @returns {Promise<import('../../shared/contracts.js').OutputPdf>}
 */
export async function createChinesePdf({
  pages, translations, fontBytes, signal, onProgress = () => {}, sourceDocument, canvasFactory,
}) {
  signal?.throwIfAborted();
  const expected = chunkPages(pages);
  const translated = new Map(translations.map(item => [item.id, item]));
  if (translated.size !== translations.length || expected.length !== translations.length ||
      expected.some(chunk => {
        const item = translated.get(chunk.id);
        return !item || item.sourcePage !== chunk.sourcePage || item.index !== chunk.index ||
          typeof item.text !== 'string' || !item.text.trim();
      })) {
    throw new AppError('INCOMPLETE_TRANSLATION', 'Every source chunk must be translated successfully before export.');
  }
  if (!pages.length) throw new AppError('EMPTY_DOCUMENT', 'No source pages to export.');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Simplified Chinese translation');
  pdf.setProducer('Parallel local PDF translator');
  pdf.registerFontkit(fontkit);
  let font;
  try {
    font = await pdf.embedFont(fontBytes, { subset: false });
  } catch {
    throw new AppError('FONT', 'Cannot load the bundled Chinese font. Check the installation.');
  }
  const labelFont = await pdf.embedFont(StandardFonts.Helvetica);
  if (sourceDocument && pages.every(page => page.layout)) {
    return createLayoutPdf({ pdf, font, labelFont, pages, translations, expected,
      sourceDocument, signal, onProgress, canvasFactory });
  }
  /** @type {import('../../shared/contracts.js').OutputPdf['pageRanges']} */
  const pageRanges = {};
  const [width, height] = PageSizes.A4;
  const margin = 36;
  for (const source of pages) {
    signal?.throwIfAborted();
    const text = source.kind === 'blank' ? 'Blank source page'
      : expected.filter(chunk => chunk.sourcePage === source.sourcePage)
        .map(chunk => translated.get(chunk.id).text).join('\n\n');
    const lines = wrapText(text, { font, fontSize: 12, maxWidth: width - margin * 2 });
    const first = pdf.getPageCount() + 1;
    let page;
    let y = 0;
    let continuation = 0;
    for (const line of lines) {
      if (!page || y < margin + 18) {
        page = pdf.addPage(PageSizes.A4);
        continuation++;
        page.drawText(`Source page ${source.sourcePage} | Chinese translation | Part ${continuation}`, {
          x: margin, y: height - margin, size: 9, font: labelFont, color: rgb(.3, .4, .42),
        });
        page.drawText(`Output page ${pdf.getPageCount()}`, { x: margin, y: 18, size: 9, font: labelFont });
        y = height - margin - 30;
      }
      if (line) page.drawText(line, { x: margin, y, size: 12, font, color: rgb(.1, .16, .18) });
      y -= 18;
    }
    pageRanges[source.sourcePage] = { first, last: pdf.getPageCount() };
    onProgress({ phase: 'generating', sourcePage: source.sourcePage, completedChunks: translations.length, totalChunks: expected.length });
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal?.throwIfAborted();
  const bytes = await pdf.save();
  signal?.throwIfAborted();
  return { bytes, pageRanges };
}
