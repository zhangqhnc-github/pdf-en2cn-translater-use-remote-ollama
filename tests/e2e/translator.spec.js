import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { makePdf, makeProtectedPdf, makeLayoutPdf } from '../fixtures/createFixtures.js';

GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).href;

async function upload(page, bytes, name = 'english.pdf') {
  await page.getByLabel('Open PDF', { exact: true }).setInputFiles({
    name, mimeType: 'application/pdf', buffer: Buffer.from(bytes),
  });
}
async function documentWith(text) {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(text, { x: 36, y: 700, size: 12 });
  return pdf.save();
}

test('renders both PDFs, downloads Chinese, and reopens the same output in Edge', async ({ page }) => {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/Warning:.*(font|subrs|subrIndex)/i.test(message.text())) errors.push(message.text());
  });
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith('http://127.0.0.1:3101')) external.push(req.url());
  });
  await page.goto('/');
  await expect(page.getByLabel('Local model', { exact: true })).toHaveValue('qwen-local');
  await upload(page, await makePdf());
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const downloadButton = page.getByRole('button', { name: 'Download Chinese PDF' });
  await expect(downloadButton).toBeEnabled({ timeout: 60000 });
  await expect(page.locator('canvas[data-rendered="true"]')).toHaveCount(2);
  const pending = page.waitForEvent('download');
  await downloadButton.click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('english.zh-CN.pdf');
  const bytes = new Uint8Array(await readFile(await download.path()));
  const task = getDocument({ data: bytes.slice() });
  const document = await task.promise;
  const content = await (await document.getPage(1)).getTextContent();
  expect(content.items.map(item => item.str || '').join(' ')).toContain('123.45 USD');
  expect(content.items.map(item => item.str || '').join('')).toContain('\u4f60\u597d');
  await task.destroy();
  await page.screenshot({ path: 'test-results/translator.png', fullPage: true });
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('reports scanned and protected PDFs without a misleading download', async ({ page }) => {
  await page.goto('/');
  await upload(page, await makePdf({ mode: 'image' }));
  await expect(page.getByRole('alert')).toContainText('OCR');
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
  await upload(page, await makeProtectedPdf());
  await expect(page.getByRole('alert')).toContainText('Password');
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
});

test('cancel and replacement ignore late output; changing the model invalidates download', async ({ page }) => {
  await page.goto('/');
  await upload(page, await documentWith('SLOW'));
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await upload(page, await makePdf());
  await page.waitForTimeout(3500);
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeEnabled({ timeout: 60000 });
  await page.getByLabel('Local model', { exact: true }).selectOption('other-local');
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
});

test('maps long translations to continuation pages and stacks panes on narrow windows', async ({ page }) => {
  await page.goto('/');
  await upload(page, await documentWith('LONG'));
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeEnabled({ timeout: 60000 });
  await expect(page.getByText(/Translation of source page 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Chinese PDF next page' }).click();
  await expect(page.getByLabel('Chinese PDF page', { exact: true })).toHaveValue('2');
  await expect(page.getByLabel('English PDF page', { exact: true })).toHaveValue('1');
  await page.setViewportSize({ width: 700, height: 900 });
  const left = await page.getByRole('region', { name: 'English PDF' }).boundingBox();
  const right = await page.getByRole('region', { name: 'Chinese PDF' }).boundingBox();
  expect(right.y).toBeGreaterThan(left.y + left.height - 1);
});

test('keeps original visible and allows retry after Ollama failure', async ({ page }) => {
  await page.goto('/');
  await upload(page, await documentWith('FAIL'));
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'English PDF' }).locator('canvas')).toBeVisible();
});

test('page-oriented workflow translates page 120 on click and downloads completed pages only', async ({ page }) => {
  const requestedPages = [];
  page.on('request', request => {
    if (request.url().endsWith('/api/translate')) {
      requestedPages.push(Number(request.postDataJSON().text.match(/Source page (\d+)/)[1]));
    }
  });
  await page.goto('/');
  await upload(page, await makePdf({ pageCount: 120 }), 'large.pdf');
  const translate = page.getByRole('button', { name: 'Translate', exact: true });
  const download = page.getByRole('button', { name: 'Download Chinese PDF' });
  const englishPage = page.getByLabel('English PDF page', { exact: true });
  const chinese = page.getByRole('region', { name: 'Chinese PDF' });
  await expect(translate).toBeEnabled();
  await englishPage.fill('120');
  await expect(englishPage).toHaveValue('120');
  await translate.click();
  await expect(download).toBeEnabled({ timeout: 60000 });
  await expect(chinese.locator('canvas[data-rendered="true"]')).toHaveCount(1);
  expect(requestedPages).toEqual([120]);

  await englishPage.fill('1');
  await expect(chinese.locator('canvas')).toHaveCount(0);
  await expect(chinese.getByText(/Click Translate/)).toBeVisible();
  await expect(translate).toBeEnabled();
  await englishPage.fill('120');
  await expect(chinese.locator('canvas[data-rendered="true"]')).toHaveCount(1);
  expect(requestedPages).toEqual([120]);

  await englishPage.fill('1');
  await translate.click();
  await expect(download).toBeEnabled({ timeout: 60000 });
  expect(requestedPages).toEqual([120, 1]);
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('large.zh-CN.pdf');
  const task = getDocument({ data: new Uint8Array(await readFile(await file.path())) });
  try {
    const document = await task.promise;
    expect(document.numPages).toBe(2);
    const first = await (await document.getPage(1)).getTextContent();
    const last = await (await document.getPage(2)).getTextContent();
    expect(first.items.map(item => item.str || '').join(' ')).toContain('\u6e90\u98751');
    expect(last.items.map(item => item.str || '').join(' ')).toContain('\u6e90\u9875120');
  } finally { await task.destroy(); }
  await englishPage.fill('120');
  await expect(page.getByLabel('Chinese PDF page', { exact: true })).toHaveValue('2');
  await translate.click();
  await expect(download).toBeEnabled({ timeout: 60000 });
  expect(requestedPages).toEqual([120, 1]);
});

test('page-oriented OCR restriction applies only to the selected source page', async ({ page }) => {
  await page.goto('/');
  await upload(page, await makePdf({ mode: 'mixed', pageCount: 3 }));
  const translate = page.getByRole('button', { name: 'Translate', exact: true });
  const englishPage = page.getByLabel('English PDF page', { exact: true });
  const chinese = page.getByRole('region', { name: 'Chinese PDF' });
  await expect(translate).toBeEnabled();
  await translate.click();
  await expect(page.getByRole('button', { name: 'Download Chinese PDF' })).toBeEnabled({ timeout: 60000 });
  await englishPage.fill('3');
  await expect(translate).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('OCR');
  await expect(chinese.locator('canvas')).toHaveCount(0);
  await englishPage.fill('1');
  await expect(translate).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(chinese.locator('canvas[data-rendered="true"]')).toHaveCount(1);
});

test('preserves source layout and artwork in the Chinese preview and download', async ({ page }) => {
  await page.goto('/');
  await upload(page, await makeLayoutPdf(), 'layout.pdf');
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const download = page.getByRole('button', { name: 'Download Chinese PDF' });
  await expect(download).toBeEnabled({ timeout: 60000 });
  await expect(page.getByRole('region', { name: 'Chinese PDF' }).locator('canvas[data-rendered="true"]')).toHaveCount(1);
  const pixel = await page.evaluate(() => {
    const canvas = document.querySelector('section[aria-label="Chinese PDF"] canvas');
    const scale = canvas.width / 600;
    return [...canvas.getContext('2d').getImageData(Math.round(500 * scale), Math.round(350 * scale), 1, 1).data];
  });
  expect(pixel).toEqual([255, 0, 0, 255]);
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('layout.zh-CN.pdf');
  const bytes = new Uint8Array(await readFile(await file.path()));
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 600, height: 400 });
  const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
  try {
    const document = await task.promise;
    const content = await (await document.getPage(1)).getTextContent();
    const title = content.items.find(item => item.str?.includes('\u5e74\u5ea6\u62a5\u544a'));
    expect(title.transform[4]).toBeCloseTo(40);
    expect(title.transform[5]).toBeCloseTo(350);
    expect(title.height).toBeCloseTo(24);
  } finally { await task.destroy(); }
});
