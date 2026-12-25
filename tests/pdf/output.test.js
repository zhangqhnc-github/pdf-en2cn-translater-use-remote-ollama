import { test, expect, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { createChinesePdf } from '../../src/pdf/createChinesePdf.js';
import { loadPdf, disposePdf } from '../../src/pdf/loadPdf.js';

const pages = [
  { sourcePage: 1, kind: 'text', paragraphs: ['Hello'], warnings: [] },
  { sourcePage: 2, kind: 'blank', paragraphs: [], warnings: [] },
];
const translations = [{ id: '1:0', sourcePage: 1, index: 0, text: '\u4f60\u597d 123.45 USD' }];
const fontBytes = await readFile('public/fonts/NotoSansSC-Regular.otf');

test('embeds Chinese and preserves a blank source page in a re-openable PDF', async () => {
  const result = await createChinesePdf({ pages, translations, fontBytes });
  const document = await loadPdf(result.bytes);
  try {
    expect(result.pageRanges).toEqual({ 1: { first: 1, last: 1 }, 2: { first: 2, last: 2 } });
    const content = await (await document.getPage(1)).getTextContent();
    expect(content.items.map(item => item.str || '').join(' ')).toContain('\u4f60\u597d 123.45 USD');
    expect(document.numPages).toBe(2);
  } finally { await disposePdf(document); }
});
test('adds continuation pages instead of clipping a long Chinese translation', async () => {
  const result = await createChinesePdf({
    pages, translations: [{ ...translations[0], text: '\u4e2d\u6587\u7ffb\u8bd1'.repeat(1000) }], fontBytes,
  });
  expect(result.pageRanges[1].last).toBeGreaterThan(1);
  expect(result.pageRanges[2].first).toBe(result.pageRanges[1].last + 1);
  const document = await loadPdf(result.bytes);
  try {
    let text = '';
    for (let index = 1; index <= result.pageRanges[1].last; index++) {
      const content = await (await document.getPage(index)).getTextContent();
      text += content.items.map(item => item.str || '').join('');
    }
    expect((text.match(/\u4e2d/g) || []).length).toBe(1000);
  } finally { await disposePdf(document); }
});
test('reopens sparse completed pages with their original source-page labels', async () => {
  const result = await createChinesePdf({
    pages: [
      { sourcePage: 1, kind: 'text', paragraphs: ['First'], warnings: [] },
      { sourcePage: 120, kind: 'text', paragraphs: ['Last'], warnings: [] },
    ],
    translations: [
      { id: '1:0', sourcePage: 1, index: 0, text: '\u4f60\u597d' },
      { id: '120:0', sourcePage: 120, index: 0, text: '\u518d\u89c1' },
    ],
    fontBytes,
  });
  const document = await loadPdf(result.bytes);
  try {
    expect(document.numPages).toBe(2);
    const first = await (await document.getPage(1)).getTextContent();
    const last = await (await document.getPage(2)).getTextContent();
    expect(first.items.map(item => item.str || '').join(' ')).toContain('Source page 1');
    expect(last.items.map(item => item.str || '').join(' ')).toContain('Source page 120');
  } finally { await disposePdf(document); }
});
test('rejects incomplete, duplicate, or unexpected translations', async () => {
  for (const invalid of [[], [...translations, ...translations], [{ ...translations[0], id: '3:0' }]]) {
    await expect(createChinesePdf({ pages, translations: invalid, fontBytes })).rejects.toMatchObject({ code: 'INCOMPLETE_TRANSLATION' });
  }
});
test('does not publish output after cancellation', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(createChinesePdf({ pages, translations, fontBytes, signal: controller.signal }))
    .rejects.toMatchObject({ name: 'AbortError' });
});

test('renders mixed Chinese and Latin glyphs without corrupt-font diagnostics', async () => {
  const diagnostics = [];
  const spy = vi.spyOn(console, 'log').mockImplementation(message => diagnostics.push(String(message)));
  let document;
  try {
    const output = await createChinesePdf({
      pages, translations: [{ ...translations[0], text: '\u4f60\u597d\uff0c\u4e16\u754c\u3002\u53d1\u7968\u603b\u989d\uff1a123.45 USD' }], fontBytes,
    });
    document = await loadPdf(output.bytes);
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, viewport }).promise;
    expect(diagnostics.filter(message => /subrs|subrIndex|font file Type/i.test(message))).toEqual([]);
  } finally {
    if (document) await disposePdf(document);
    spy.mockRestore();
  }
});
