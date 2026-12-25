import { test, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { loadPdf, disposePdf } from '../../src/pdf/loadPdf.js';
import { extractPages } from '../../src/pdf/extractPages.js';
import { chunkPages } from '../../src/pdf/chunkPages.js';
import { createChinesePdf } from '../../src/pdf/createChinesePdf.js';
import { makeLayoutPdf } from '../fixtures/createFixtures.js';

const fontBytes = await readFile('public/fonts/NotoSansSC-Regular.otf');
const canvasFactory = (width, height) => createCanvas(width, height);

test('renders source artwork without the original English text', async () => {
  const { renderPageBackground } = await import('../../src/pdf/renderPageBackground.js');
  const source = await loadPdf(await makeLayoutPdf());
  try {
    const background = await renderPageBackground(source, 1, { canvasFactory, scale: 1 });
    const image = await loadImage(background.bytes);
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(40, 20, 230, 50).data;
    expect([...pixels].every(value => value === 255)).toBe(true);
    expect([...context.getImageData(500, 350, 1, 1).data]).toEqual([255, 0, 0, 255]);
    expect(background).toMatchObject({ width: 600, height: 400 });
  } finally { await disposePdf(source); }
});

test('preserves source size, artwork, text position, color and heading size', async () => {
  const source = await loadPdf(await makeLayoutPdf());
  let output;
  try {
    const pages = await extractPages(source);
    const chunks = chunkPages(pages);
    const translations = chunks.map(chunk => ({ ...chunk,
      text: chunk.blockIndex === 0 ? '\u5e74\u5ea6\u62a5\u544a' : '\u4e2d\u6587' }));
    const result = await createChinesePdf({ pages, translations, fontBytes,
      sourceDocument: source, canvasFactory });
    const reopened = await PDFDocument.load(result.bytes);
    expect(reopened.getPage(0).getSize()).toEqual({ width: 600, height: 400 });
    output = await loadPdf(result.bytes);
    const page = await output.getPage(1);
    const content = await page.getTextContent();
    const title = content.items.find(item => item.str?.includes('\u5e74\u5ea6\u62a5\u544a'));
    expect(title.transform[4]).toBeCloseTo(40);
    expect(title.transform[5]).toBeCloseTo(350);
    expect(title.height).toBeCloseTo(24);
    const operators = await page.getOperatorList();
    expect(operators.fnArray.some((op, index) => op === OPS.setTextRenderingMode &&
      operators.argsArray[index]?.[0] === 2)).toBe(true);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = canvasFactory(viewport.width, viewport.height);
    await page.render({ canvas, viewport }).promise;
    const context = canvas.getContext('2d');
    expect([...context.getImageData(500, 350, 1, 1).data]).toEqual([255, 0, 0, 255]);
    const pixels = context.getImageData(40, 20, 220, 50).data;
    let blue = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 2] > pixels[index] * 2 && pixels[index] < 150) blue++;
    }
    expect(blue).toBeGreaterThan(0);
    expect(content.items.map(item => item.str || '').join(' ')).not.toContain('Annual Report');
  } finally {
    await disposePdf(source);
    await disposePdf(output);
  }
}, 30000);

test('places all overflow text on source-sized continuation pages without clipping', async () => {
  const source = await loadPdf(await makeLayoutPdf());
  let output;
  try {
    const pages = await extractPages(source);
    const translations = chunkPages(pages).map(chunk => ({ ...chunk,
      text: chunk.blockIndex === 0 ? '\u4e2d'.repeat(2000) : '\u6587' }));
    const result = await createChinesePdf({ pages, translations, fontBytes,
      sourceDocument: source, canvasFactory });
    expect(result.pageRanges[1].last).toBeGreaterThan(1);
    output = await loadPdf(result.bytes);
    let text = '';
    for (let number = 1; number <= output.numPages; number++) {
      const page = await output.getPage(number);
      expect(page.getViewport({ scale: 1 })).toMatchObject({ width: 600, height: 400 });
      const content = await page.getTextContent();
      text += content.items.map(item => item.str || '').join('');
    }
    expect((text.match(/\u4e2d/g) || []).length).toBe(2000);
    expect(result.warnings.join(' ')).toMatch(/continuation/i);
  } finally {
    await disposePdf(source);
    await disposePdf(output);
  }
}, 30000);

test('bounds large background canvases and honors cancellation before rendering', async () => {
  const { renderPageBackground } = await import('../../src/pdf/renderPageBackground.js');
  const pdf = await PDFDocument.create();
  pdf.addPage([5000, 5000]);
  const source = await loadPdf(await pdf.save());
  let pixelCount = 0;
  try {
    await renderPageBackground(source, 1, {
      canvasFactory: (width, height) => {
        pixelCount = width * height;
        return canvasFactory(width, height);
      },
    });
    expect(pixelCount).toBeLessThanOrEqual(4_000_000);
    const controller = new AbortController();
    controller.abort();
    await expect(renderPageBackground(source, 1, { canvasFactory, signal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
  } finally { await disposePdf(source); }
});

test('cancels an active background render and releases its canvas', async () => {
  const { renderPageBackground } = await import('../../src/pdf/renderPageBackground.js');
  const source = await loadPdf(await makeLayoutPdf());
  const controller = new AbortController();
  let canvas;
  try {
    await expect(renderPageBackground(source, 1, { signal: controller.signal,
      canvasFactory: (width, height) => {
        canvas = canvasFactory(width, height);
        queueMicrotask(() => controller.abort());
        return canvas;
      } })).rejects.toMatchObject({ name: 'AbortError' });
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  } finally { await disposePdf(source); }
});

test('rejects tiny pages when continuation labels and readable text cannot fit', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([40, 40]).drawText('Title', { x: 4, y: 24, size: 12 });
  const source = await loadPdf(await pdf.save());
  try {
    const pages = await extractPages(source);
    const translations = chunkPages(pages).map(chunk => ({ ...chunk, text: '\u4e2d'.repeat(100) }));
    let failure;
    try {
      await createChinesePdf({ pages, translations, fontBytes, sourceDocument: source, canvasFactory });
    } catch (error) { failure = error; }
    expect(failure?.code).toBe('LAYOUT');
  } finally { await disposePdf(source); }
}, 30000);

test('shrinks oversized glyphs to fit narrow source regions instead of aborting export', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]).drawText('A', { x: 30, y: 150, size: 12 });
  const source = await loadPdf(await pdf.save());
  let output;
  try {
    const pages = await extractPages(source);
    pages[0].blocks[0].width = 11;
    const translations = chunkPages(pages).map(chunk => ({ ...chunk, text: '\u4e2d' }));
    const result = await createChinesePdf({ pages, translations, fontBytes, sourceDocument: source, canvasFactory });
    output = await loadPdf(result.bytes);
    const content = await (await output.getPage(1)).getTextContent();
    const chinese = content.items.find(item => item.str?.includes('\u4e2d'));
    expect(chinese.height).toBeGreaterThanOrEqual(8);
    expect(chinese.width).toBeLessThanOrEqual(11);
  } finally {
    await disposePdf(source);
    await disposePdf(output);
  }
}, 30000);

test('keeps translated glyph ink within the top of the source page', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]).drawText('A', { x: 40, y: 285, size: 20 });
  const source = await loadPdf(await pdf.save());
  let output;
  try {
    const pages = await extractPages(source);
    const translations = chunkPages(pages).map(chunk => ({ ...chunk, text: '\u4e2d' }));
    const result = await createChinesePdf({ pages, translations, fontBytes, sourceDocument: source, canvasFactory });
    output = await loadPdf(result.bytes);
    const content = await (await output.getPage(1)).getTextContent();
    const chinese = content.items.find(item => item.str?.includes('\u4e2d'));
    const face = fontkit.create(fontBytes);
    const inkHeight = face.glyphForCodePoint(0x4e2d).bbox.maxY / face.unitsPerEm * chinese.height;
    expect(chinese.transform[5] + inkHeight).toBeLessThanOrEqual(300);
  } finally {
    await disposePdf(source);
    await disposePdf(output);
  }
}, 30000);
