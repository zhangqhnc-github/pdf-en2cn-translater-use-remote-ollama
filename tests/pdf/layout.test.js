import { test, expect, beforeAll } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { wrapText } from '../../src/pdf/layoutText.js';

let font;
beforeAll(async () => {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  font = await pdf.embedFont(await readFile('public/fonts/NotoSansSC-Regular.otf'), { subset: true });
});

test('wraps Chinese without spaces and long identifiers within measured bounds', () => {
  const text = '\u4e2d\u6587\u7ffb\u8bd1'.repeat(10) + ' verylongidentifier'.repeat(10);
  const lines = wrapText(text, { font, fontSize: 12, maxWidth: 72 });
  expect(lines.length).toBeGreaterThan(10);
  expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''));
  expect(lines.every(line => font.widthOfTextAtSize(line, 12) <= 72)).toBe(true);
});
test('preserves blank paragraph breaks', () => {
  expect(wrapText('First\n\nSecond', { font, fontSize: 12, maxWidth: 500 }))
    .toEqual(['First', '', 'Second']);
});
test('rejects an impossible width and missing glyphs instead of looping or drawing boxes', () => {
  expect(() => wrapText('Text', { font, fontSize: 12, maxWidth: 0 })).toThrow();
  expect(() => wrapText('\u{10FFFF}', { font, fontSize: 12, maxWidth: 100 })).toThrow(/glyph/i);
});
