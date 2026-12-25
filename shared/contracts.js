/** @typedef {{text: string, x: number, y: number, baseline: number, width: number, height: number, fontSize: number, color: number[], bold: boolean, italic: boolean, rotation: number}} TextBlock */
/** @typedef {{sourcePage: number, kind: 'text'|'blank'|'needs-ocr', paragraphs: string[], warnings: string[], layout?: {width: number, height: number}, blocks?: TextBlock[]}} SourcePage */
/** @typedef {{id: string, sourcePage: number, index: number, text: string, blockIndex?: number}} Chunk */
/** @typedef {Chunk} Translation */
/** @typedef {{name: string}} Model */
/** @typedef {{phase: 'extracting'|'translating'|'generating', sourcePage: number|null, completedChunks: number, totalChunks: number}} Progress */
/** @typedef {{bytes: Uint8Array, pageRanges: Record<number, {first: number, last: number}>, warnings?: string[]}} OutputPdf */
export const MAX_FILE_BYTES = 26_214_400;
export const MAX_CHUNK_POINTS = 2000;

export class AppError extends Error {
  constructor(code, message, status = 400, retryable = false) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}
