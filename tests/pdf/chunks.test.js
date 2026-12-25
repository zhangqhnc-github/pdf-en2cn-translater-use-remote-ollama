import { test, expect } from 'vitest';
import { chunkPages } from '../../src/pdf/chunkPages.js';

const source = text => [{ sourcePage: 1, kind: 'text', paragraphs: [text], warnings: [] }];
test('splits oversized Unicode text without losing content or surrogate pairs', () => {
  const text = '\u{1F600}'.repeat(2001);
  const chunks = chunkPages(source(text));
  expect(chunks.map(chunk => [...chunk.text].length)).toEqual([2000, 1]);
  expect(chunks.map(chunk => chunk.text).join('')).toBe(text);
  expect(chunks.map(chunk => chunk.id)).toEqual(['1:0', '1:1']);
});
test('prefers sentence boundaries while preserving paragraphs and source page identity', () => {
  const chunks = chunkPages([
    { sourcePage: 1, kind: 'blank', paragraphs: [], warnings: [] },
    { sourcePage: 2, kind: 'text', paragraphs: ['First sentence. Second sentence.', 'Third.'], warnings: [] },
  ], { maxCodePoints: 20 });
  expect(chunks.map(chunk => chunk.text).join('')).toBe('First sentence. Second sentence.\n\nThird.');
  expect(chunks.map(chunk => chunk.sourcePage)).toEqual([2, 2, 2]);
});
test('blocks full translation when a page needs OCR', () => {
  expect(() => chunkPages([{ sourcePage: 2, kind: 'needs-ocr', paragraphs: [], warnings: [] }]))
    .toThrow(/OCR/);
});

test('chunks layout blocks independently without mixing translation regions', () => {
  const chunks = chunkPages([{
    sourcePage: 2, kind: 'text', paragraphs: ['Title\nBody'], warnings: [],
    blocks: [{ text: 'Title' }, { text: 'Body' }],
  }]);
  expect(chunks).toEqual([
    { id: '2:0', sourcePage: 2, index: 0, blockIndex: 0, text: 'Title' },
    { id: '2:1', sourcePage: 2, index: 1, blockIndex: 1, text: 'Body' },
  ]);
});
