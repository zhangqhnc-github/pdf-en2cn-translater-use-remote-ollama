// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { test, expect, vi, afterEach } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { useTranslationJob } from '../../src/translation/useTranslationJob.js';
import { makePdf } from '../fixtures/createFixtures.js';

afterEach(() => vi.unstubAllGlobals());
async function file(name = 'english.pdf') {
  const bytes = await makePdf();
  return { name, size: bytes.length, arrayBuffer: async () => bytes.slice().buffer };
}

const useJob = () => useTranslationJob({ canvasFactory: (width, height) => createCanvas(width, height) });

test('replacing a completed document invalidates download and does not mix document sessions', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  vi.stubGlobal('fetch', async url => url.startsWith('/fonts')
    ? new Response(font) : Response.json({ text: '\u4f60\u597d' }));
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  const original = await file();
  await act(() => result.current.loadFile(original));
  expect(result.current.state.error).toBeNull();
  expect(result.current.state.status).toBe('ready');
  await act(() => result.current.translate());
  expect(result.current.state.output).not.toBeNull();
  const replacement = await file('replacement.pdf');
  let finish;
  replacement.arrayBuffer = () => new Promise(resolve => { finish = resolve; });
  let work;
  act(() => { work = result.current.loadFile(replacement); });
  expect(result.current.state.output).toBeNull();
  act(() => result.current.cancel());
  finish((await makePdf()).buffer);
  await act(() => work);
  expect(result.current.state.status).toBe('cancelled');
  expect(result.current.state.filename).toBe('english.pdf');
  expect(result.current.state.output).toBeNull();
});

test('cancelling ignores a late inference response and changing model clears output', async () => {
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  vi.stubGlobal('fetch', () => pending);
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  const original = await file();
  await act(() => result.current.loadFile(original));
  let work;
  act(() => { work = result.current.translate(); });
  await waitFor(() => expect(result.current.state.status).toBe('translating'));
  act(() => result.current.cancel());
  complete(Response.json({ text: '\u4f60\u597d' }));
  await act(() => work);
  expect(result.current.state.status).toBe('cancelled');
  expect(result.current.state.output).toBeNull();
  act(() => result.current.selectModel('other-local'));
  expect(result.current.state.model).toBe('other-local');
  expect(result.current.state.outputDocument).toBeNull();
});

test('model discovery or selection does not discard a pending document upload', async () => {
  const original = await file();
  const bytes = await original.arrayBuffer();
  let release;
  original.arrayBuffer = () => new Promise(resolve => { release = resolve; });
  const { result } = renderHook(useJob);
  let loading;
  act(() => { loading = result.current.loadFile(original); });
  act(() => result.current.selectModel('discovered-local-model'));
  release(bytes);
  await act(() => loading);
  expect(result.current.state.status).toBe('ready');
  expect(result.current.state.filename).toBe('english.pdf');
  expect(result.current.state.model).toBe('discovered-local-model');
  expect(result.current.state.sourceDocument).not.toBeNull();
});

test('each click translates only the selected page and exports completed pages in source order', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  const requestedPages = [];
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.startsWith('/fonts')) return new Response(font);
    const body = JSON.parse(options.body);
    requestedPages.push(Number(body.text.match(/Source page (\d+)/)[1]));
    return Response.json({ text: '\u4f60\u597d' });
  });
  const bytes = await makePdf({ pageCount: 3 });
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  await act(() => result.current.loadFile({
    name: 'three.pdf', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer,
  }));
  act(() => result.current.selectSourcePage(3));
  await act(() => result.current.translate());
  expect(result.current.state.status).toBe('completed');
  expect(requestedPages).toEqual([3]);
  expect(result.current.state.output.pageRanges).toEqual({ 3: { first: 1, last: 1 } });

  act(() => result.current.selectSourcePage(1));
  await act(() => result.current.translate());
  expect(requestedPages).toEqual([3, 1]);
  expect(result.current.state.output.pageRanges).toEqual({
    1: { first: 1, last: 1 }, 3: { first: 2, last: 2 },
  });
  act(() => result.current.selectSourcePage(3));
  expect(result.current.state.outputPage).toBe(2);
  await act(() => result.current.translate());
  expect(requestedPages).toEqual([3, 1]);
  act(() => result.current.selectModel('different-model'));
  expect(result.current.state.output).toBeNull();
  await act(() => result.current.translate());
  expect(requestedPages).toEqual([3, 1, 3]);
  expect(result.current.state.output.pageRanges).toEqual({ 3: { first: 1, last: 1 } });
}, 30000);

test('navigation during inference keeps the captured target and validates the newly selected page', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  let finish;
  let requestedText;
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.startsWith('/fonts')) return new Response(font);
    requestedText = JSON.parse(options.body).text;
    return new Promise(resolve => { finish = resolve; });
  });
  const bytes = await makePdf({ mode: 'mixed', pageCount: 3 });
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  await act(() => result.current.loadFile({
    name: 'mixed.pdf', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer,
  }));
  let work;
  act(() => { work = result.current.translate(); });
  await waitFor(() => expect(requestedText).toContain('Source page 1'));
  act(() => result.current.selectSourcePage(3));
  expect(result.current.state.status).toBe('translating');
  await act(async () => {
    finish(Response.json({ text: '\u4f60\u597d' }));
    await work;
  });
  expect(result.current.state.sourcePage).toBe(3);
  expect(result.current.state.output.pageRanges).toEqual({ 1: { first: 1, last: 1 } });
  expect(result.current.state.status).toBe('error');
  expect(result.current.state.error.code).toBe('OCR_REQUIRED');
  act(() => result.current.selectSourcePage(2));
  expect(result.current.state.status).toBe('ready');
  expect(result.current.state.error).toBeNull();
}, 30000);

test('retry excludes unfinished pages and reuses their successful chunks', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Successful first page', { x: 36, y: 700, size: 12 });
  const longPage = pdf.addPage();
  const longText = `FIRST ${'A'.repeat(2200)} LAST`;
  for (let offset = 0; offset < longText.length; offset += 50) {
    longPage.drawText(longText.slice(offset, offset + 50), {
      x: 36, y: 790 - offset / 50 * 14, size: 12,
    });
  }
  const bytes = await pdf.save();
  const requests = [];
  let failing = true;
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.startsWith('/fonts')) return new Response(font);
    const text = JSON.parse(options.body).text;
    requests.push(text);
    if (text.includes('LAST') && failing) return Response.json({
      error: { code: 'INVALID_OUTPUT', message: 'Truncated', retryable: false },
    }, { status: 502 });
    return Response.json({ text: '\u4f60\u597d' });
  });
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  await act(() => result.current.loadFile({
    name: 'chunks.pdf', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer,
  }));
  await act(() => result.current.translate());
  act(() => result.current.selectSourcePage(2));
  await act(() => result.current.translate());
  expect(result.current.state.status).toBe('error');
  expect(result.current.state.output).toBeNull();
  expect(requests).toHaveLength(3);
  failing = false;
  await act(() => result.current.retry());
  expect(requests).toHaveLength(4);
  expect(requests[3]).toContain('LAST');
  expect(result.current.state.output.pageRanges).toEqual({
    1: { first: 1, last: 1 }, 2: { first: 2, last: 2 },
  });
}, 30000);

test('cancellation during PDF generation suppresses output and retry retains completed inference', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  let releaseFont;
  let requests = 0;
  let delayFont = true;
  vi.stubGlobal('fetch', async url => {
    if (url.startsWith('/fonts')) {
      if (delayFont) return new Promise(resolve => { releaseFont = resolve; });
      return new Response(font);
    }
    requests++;
    return Response.json({ text: '\u4f60\u597d' });
  });
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  const original = await file();
  await act(() => result.current.loadFile(original));
  let work;
  act(() => { work = result.current.translate(); });
  await waitFor(() => expect(result.current.state.status).toBe('generating'));
  act(() => result.current.cancel());
  await act(async () => {
    releaseFont(new Response(font));
    await work;
  });
  expect(result.current.state.status).toBe('cancelled');
  expect(result.current.state.output).toBeNull();
  delayFont = false;
  await act(() => result.current.retry());
  expect(requests).toBe(1);
  expect(result.current.state.output.pageRanges).toEqual({ 1: { first: 1, last: 1 } });
}, 30000);

test('an OCR-only page does not prevent translating text or blank pages', async () => {
  const font = await readFile('public/fonts/NotoSansSC-Regular.otf');
  vi.stubGlobal('fetch', async url => url.startsWith('/fonts')
    ? new Response(font) : Response.json({ text: '\u4f60\u597d' }));
  const bytes = await makePdf({ mode: 'mixed', pageCount: 3 });
  const { result } = renderHook(useJob);
  act(() => result.current.selectModel('local-model'));
  await act(() => result.current.loadFile({
    name: 'mixed.pdf', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer,
  }));
  expect(result.current.state.status).toBe('ready');
  await act(() => result.current.translate());
  expect(result.current.state.output.pageRanges).toEqual({ 1: { first: 1, last: 1 } });
  act(() => result.current.selectSourcePage(3));
  await act(() => result.current.translate());
  expect(result.current.state.error.code).toBe('OCR_REQUIRED');
  act(() => result.current.selectSourcePage(2));
  await act(() => result.current.translate());
  expect(result.current.state.status).toBe('completed');
  expect(result.current.state.output.pageRanges).toEqual({
    1: { first: 1, last: 1 }, 2: { first: 2, last: 2 },
  });
}, 30000);
