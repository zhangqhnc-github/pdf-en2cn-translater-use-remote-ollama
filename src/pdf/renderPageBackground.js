import { OPS, AnnotationMode } from 'pdfjs-dist/legacy/build/pdf.mjs';

const textOps = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);

export function browserCanvasFactory(width, height) {
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function renderPageBackground(document, sourcePage, {
  signal = undefined, canvasFactory = browserCanvasFactory, scale = 1.5,
} = {}) {
  signal?.throwIfAborted();
  const page = await document.getPage(sourcePage);
  signal?.throwIfAborted();
  const original = page.getViewport({ scale: 1 });
  const boundedScale = Math.min(scale, 1.5, 4096 / original.width, 4096 / original.height,
    Math.sqrt(4_000_000 / (original.width * original.height)));
  const viewport = page.getViewport({ scale: boundedScale });
  const canvas = canvasFactory(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)));
  const task = page.render({
    canvas, viewport, annotationMode: AnnotationMode.DISABLE,
    operationsFilter: (index, operators) => !textOps.has(operators.fnArray[index]),
  });
  const abort = () => task.cancel();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    await task.promise;
    signal?.throwIfAborted();
    const encoded = canvas.toDataURL('image/png').split(',')[1];
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    return { bytes, width: original.width, height: original.height };
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    canvas.width = 0;
    canvas.height = 0;
  }
}
