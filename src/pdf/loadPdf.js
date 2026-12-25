import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
import { AppError, MAX_FILE_BYTES } from '../../shared/contracts.js';

const nodeWorkerPath = '../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs';
GlobalWorkerOptions.workerSrc = typeof process !== 'undefined' && !!process.versions?.node
  ? new URL(nodeWorkerPath, import.meta.url).href
  : workerUrl;

export async function loadPdf(bytes, { signal = undefined, sourceLimits = true } = {}) {
  signal?.throwIfAborted();
  if (!bytes?.length || sourceLimits && bytes.length > MAX_FILE_BYTES) throw new AppError('FILE_SIZE', 'Choose a PDF up to 25 MiB.');
  const task = getDocument({
    data: bytes.slice(),
    enableXfa: false,
    useSystemFonts: true,
  });
  const abort = () => { void task.destroy(); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const document = await task.promise;
    signal?.throwIfAborted();
    return document;
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    await task.destroy();
    if (error instanceof AppError) throw error;
    if (error.name === 'PasswordException') throw new AppError('PASSWORD_REQUIRED', 'Password-protected PDFs are not supported. Open an unprotected copy.');
    const failure = new AppError('INVALID_PDF', 'Cannot read this PDF. It may be corrupt or unsupported.');
    failure.cause = error;
    throw failure;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

export async function disposePdf(document) {
  if (document) await document.loadingTask.destroy();
}
