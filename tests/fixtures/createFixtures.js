import { PDFDocument, PDFName, PDFHexString, StandardFonts, rgb } from 'pdf-lib';

export async function makePdf({ mode = 'text', pageCount = 1 } = {}) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++) {
    const page = pdf.addPage([595, 842]);
    if (mode === 'text' || mode === 'mixed' && index === 0) {
      page.drawText('Hello world. Invoice total: 123.45 USD', { x: 36, y: 760, size: 12 });
      page.drawText(`Source page ${index + 1}`, { x: 36, y: 730, size: 12 });
    } else if (mode === 'columns') {
      page.drawText('Left first', { x: 36, y: 760, size: 12 });
      page.drawText('Right first', { x: 330, y: 760, size: 12 });
      page.drawText('Left second', { x: 36, y: 730, size: 12 });
      page.drawText('Right second', { x: 330, y: 730, size: 12 });
    } else if (mode === 'image' || mode === 'mixed' && index === 2) {
      const image = await pdf.embedPng(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ioAAAAASUVORK5CYII=');
      page.drawImage(image, { x: 36, y: 500, width: 200, height: 200 });
    } else if (mode === 'vector') {
      page.drawRectangle({ x: 36, y: 500, width: 200, height: 200 });
    }
  }
  return pdf.save();
}

export async function makeProtectedPdf() {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const encryption = pdf.context.obj({
    Filter: PDFName.of('Standard'), V: 1, R: 2, Length: 40, P: -4,
    O: PDFHexString.of('00'.repeat(32)), U: PDFHexString.of('00'.repeat(32)),
  });
  pdf.context.trailerInfo.Encrypt = pdf.context.register(encryption);
  pdf.context.trailerInfo.ID = pdf.context.obj([
    PDFHexString.of('11'.repeat(16)), PDFHexString.of('11'.repeat(16)),
  ]);
  return pdf.save({ useObjectStreams: false });
}

export async function makeLayoutPdf() {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([600, 400]);
  page.drawText('Annual Report', { x: 40, y: 350, size: 24, font: bold, color: rgb(.2, .4, .8) });
  page.drawText('Left column first.', { x: 40, y: 290, size: 12 });
  page.drawText('Left column second.', { x: 40, y: 270, size: 12 });
  page.drawText('Right column first.', { x: 330, y: 290, size: 12 });
  page.drawText('Right column second.', { x: 330, y: 270, size: 12 });
  page.drawRectangle({ x: 40, y: 160, width: 480, height: 40, borderWidth: 1 });
  page.drawLine({ start: { x: 280, y: 160 }, end: { x: 280, y: 200 }, thickness: 1 });
  page.drawText('Item', { x: 50, y: 175, size: 12 });
  page.drawText('123.45 USD', { x: 300, y: 175, size: 12 });
  page.drawRectangle({ x: 480, y: 30, width: 70, height: 50, color: rgb(1, 0, 0) });
  const image = await pdf.embedPng(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ioAAAAASUVORK5CYII=');
  page.drawImage(image, { x: 60, y: 30, width: 40, height: 40 });
  return pdf.save();
}
