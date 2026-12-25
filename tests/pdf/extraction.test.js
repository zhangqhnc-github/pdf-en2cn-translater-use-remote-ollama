import { test, expect } from 'vitest';
import { loadPdf, disposePdf } from '../../src/pdf/loadPdf.js';
import { extractPages } from '../../src/pdf/extractPages.js';
import { makePdf, makeProtectedPdf, makeLayoutPdf } from '../fixtures/createFixtures.js';
import { PDFDocument } from 'pdf-lib';

test('extracts English paragraphs and distinguishes blank and scanned pages', async () => {
  const document = await loadPdf(await makePdf({ mode: 'mixed', pageCount: 3 }));
  try {
    const pages = await extractPages(document);
    expect(pages.map(page => page.kind)).toEqual(['text', 'blank', 'needs-ocr']);
    expect(pages[0].paragraphs.join('\n')).toContain('Invoice total: 123.45 USD');
  } finally { await disposePdf(document); }
});

test('reads two columns in column-major order and discloses the heuristic', async () => {
  const document = await loadPdf(await makePdf({ mode: 'columns' }));
  try {
    const [page] = await extractPages(document);
    expect(page.paragraphs.join('\n')).toBe('Left first\nLeft second\nRight first\nRight second');
    expect(page.warnings.length).toBeGreaterThan(0);
  } finally { await disposePdf(document); }
});

test('does not silently classify vector artwork as a blank page', async () => {
  const document = await loadPdf(await makePdf({ mode: 'vector' }));
  try {
    expect((await extractPages(document))[0].kind).toBe('needs-ocr');
  } finally { await disposePdf(document); }
});

test('rejects oversized, corrupt, and protected PDFs actionably', async () => {
  await expect(loadPdf(new Uint8Array(26_214_401))).rejects.toMatchObject({ code: 'FILE_SIZE' });
  await expect(loadPdf(new TextEncoder().encode('not a PDF'))).rejects.toMatchObject({ code: 'INVALID_PDF' });
  await expect(loadPdf(await makeProtectedPdf())).rejects.toMatchObject({ code: 'PASSWORD_REQUIRED' });
});

test('honors cancellation before loading or extraction', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(loadPdf(await makePdf(), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
});

test('loads and extracts source PDFs with more than 100 pages', async () => {
  const document = await loadPdf(await makePdf({ pageCount: 120 }));
  try {
    expect(document.numPages).toBe(120);
    const pages = await extractPages(document);
    expect(pages).toHaveLength(120);
    expect(pages[119].paragraphs.join(' ')).toContain('Source page 120');
  } finally { await disposePdf(document); }
});

test('retains page dimensions and separate styled text regions for layout translation', async () => {
  const document = await loadPdf(await makeLayoutPdf());
  try {
    const [page] = await extractPages(document);
    expect(page.layout).toMatchObject({ width: 600, height: 400 });
    const title = page.blocks.find(block => block.text === 'Annual Report');
    expect(title).toMatchObject({ x: 40, baseline: 50, fontSize: 24, bold: true });
    expect(title.color).toEqual([.2, .4, .8]);
    const left = page.blocks.find(block => block.text.includes('Left column'));
    const right = page.blocks.find(block => block.text.includes('Right column'));
    expect(left.text).not.toContain('Right');
    expect(right.text).not.toContain('Left');
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(page.blocks.some(block => block.text === 'Item')).toBe(true);
    expect(page.blocks.some(block => block.text === '123.45 USD')).toBe(true);
  } finally { await disposePdf(document); }
});

test('keeps closely spaced ruled table cells as independent translation regions', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([200, 200]);
  page.drawRectangle({ x: 20, y: 90, width: 40, height: 40, borderWidth: 1 });
  page.drawLine({ start: { x: 40, y: 90 }, end: { x: 40, y: 130 }, thickness: 1 });
  page.drawLine({ start: { x: 20, y: 110 }, end: { x: 60, y: 110 }, thickness: 1 });
  for (const [text, x, y] of [['A', 25, 118], ['B', 45, 118], ['C', 25, 98], ['D', 45, 98]]) {
    page.drawText(text, { x, y, size: 12 });
  }
  const document = await loadPdf(await pdf.save());
  try {
    const [source] = await extractPages(document);
    expect(source.blocks.map(block => block.text)).toEqual(['A', 'B', 'C', 'D']);
    expect(source.blocks[0].x + source.blocks[0].width).toBeLessThanOrEqual(40);
    expect(source.blocks[0].y + source.blocks[0].height).toBeLessThanOrEqual(90);
  } finally { await disposePdf(document); }
});
