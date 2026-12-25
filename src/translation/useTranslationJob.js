import { useCallback, useEffect, useRef, useState } from 'react';
import { AppError, MAX_FILE_BYTES } from '../../shared/contracts.js';
import { loadPdf, disposePdf } from '../pdf/loadPdf.js';
import { extractPages } from '../pdf/extractPages.js';
import { chunkPages } from '../pdf/chunkPages.js';
import { createChinesePdf } from '../pdf/createChinesePdf.js';
import { runJob } from './runJob.js';

const initial = () => ({
  status: 'idle', model: '', filename: '', sourceDocument: null, outputDocument: null,
  pages: [], sourcePage: 1, outputPage: 1, output: null, error: null, progress: null,
});

export function useTranslationJob({ canvasFactory = undefined } = {}) {
  const [state, setState] = useState(initial);
  const latest = useRef(state);
  const alive = useRef(true);
  const job = useRef({
    id: 0, controller: new AbortController(), cache: new Map(),
    completedPages: new Set(),
    source: null, output: null,
  });
  const publish = useCallback(patch => {
    if (!alive.current) return;
    latest.current = { ...latest.current, ...patch };
    setState(latest.current);
  }, []);
  const invalidate = useCallback((clearCache = false) => {
    const current = job.current;
    current.controller.abort();
    current.controller = new AbortController();
    current.id++;
    if (clearCache) {
      current.cache.clear();
      current.completedPages.clear();
    }
    void disposePdf(current.output).catch(() => {});
    current.output = null;
    publish({ output: null, outputDocument: null, outputPage: 1, progress: null });
    return { id: current.id, signal: current.controller.signal };
  }, [publish]);
  const loadFile = useCallback(async file => {
    if (!file) return;
    const { id, signal } = invalidate(true);
    publish({ status: 'loading', error: null });
    let document;
    try {
      if (file.size > MAX_FILE_BYTES) throw new AppError('FILE_SIZE', 'Choose a PDF up to 25 MiB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      signal.throwIfAborted();
      document = await loadPdf(bytes, { signal });
      const pages = await extractPages(document, { signal, onProgress: progress => {
        if (id === job.current.id) publish({ progress });
      } });
      signal.throwIfAborted();
      if (id !== job.current.id) { await disposePdf(document); return; }
      void disposePdf(job.current.source).catch(() => {});
      job.current.source = document;
      let error = null;
      try { chunkPages([pages[0]]); } catch (failure) { error = failure; }
      publish({ sourceDocument: document, pages, filename: file.name, sourcePage: 1,
        status: error ? 'error' : 'ready', progress: null, error });
    } catch (error) {
      if (document && document !== job.current.source) void disposePdf(document).catch(() => {});
      if (id === job.current.id && !signal.aborted) publish({ status: 'error', error, progress: null });
    }
  }, [invalidate, publish]);
  const selectModel = useCallback(model => {
    if (latest.current.status === 'loading') {
      publish({ model });
      return;
    }
    invalidate(true);
    let error = null;
    const page = latest.current.pages.find(page => page.sourcePage === latest.current.sourcePage);
    try { if (page) chunkPages([page]); } catch (failure) { error = failure; }
    publish({ model, status: error ? 'error' : latest.current.sourceDocument ? 'ready' : 'idle', error });
  }, [invalidate, publish]);
  const translate = useCallback(async () => {
    const source = latest.current;
    if (!source.sourceDocument || !source.model ||
        ['loading', 'translating', 'generating'].includes(source.status)) return;
    const { id, signal } = invalidate();
    const progress = value => { if (id === job.current.id) publish({ progress: value }); };
    publish({ status: 'translating', error: null });
    let outputDocument;
    try {
      const selectedPages = source.pages.filter(page => page.sourcePage === source.sourcePage);
      const chunks = chunkPages(selectedPages);
      await runJob({
        chunks, model: source.model, cachedTranslations: [...job.current.cache.values()], signal,
        onProgress: progress,
        onChunk: item => { if (id === job.current.id) job.current.cache.set(item.id, item); },
      });
      signal.throwIfAborted();
      job.current.completedPages.add(source.sourcePage);
      const pages = source.pages.filter(page => job.current.completedPages.has(page.sourcePage));
      const translations = [...job.current.cache.values()]
        .filter(item => job.current.completedPages.has(item.sourcePage));
      publish({ status: 'generating' });
      const response = await fetch('/fonts/NotoSansSC-Regular.otf', { signal });
      if (!response.ok) throw new AppError('FONT', 'The bundled Chinese font is missing. Rebuild the application.');
      const fontBytes = new Uint8Array(await response.arrayBuffer());
      const output = await createChinesePdf({ pages, translations, fontBytes, signal, onProgress: progress,
        sourceDocument: source.sourceDocument, canvasFactory });
      outputDocument = await loadPdf(output.bytes, { signal, sourceLimits: false });
      signal.throwIfAborted();
      if (id !== job.current.id) { await disposePdf(outputDocument); return; }
      job.current.output = outputDocument;
      let error = null;
      const selected = latest.current.pages.find(page => page.sourcePage === latest.current.sourcePage);
      try { if (selected) chunkPages([selected]); } catch (failure) { error = failure; }
      publish({ status: error ? 'error' : output.pageRanges[latest.current.sourcePage] ? 'completed' : 'ready',
        error, output, outputDocument,
        outputPage: output.pageRanges[latest.current.sourcePage]?.first || 1, progress: null });
    } catch (error) {
      if (outputDocument) void disposePdf(outputDocument).catch(() => {});
      if (id === job.current.id && !signal.aborted) publish({ status: 'error', error, progress: null });
    }
  }, [invalidate, publish, canvasFactory]);
  const cancel = useCallback(() => {
    invalidate();
    publish({ status: 'cancelled', error: null });
  }, [invalidate, publish]);
  const selectSourcePage = useCallback(sourcePage => {
    const source = latest.current;
    const page = source.pages.find(page => page.sourcePage === sourcePage);
    if (!page) return;
    let patch = {};
    if (!['loading', 'translating', 'generating'].includes(source.status)) {
      let error = null;
      try { chunkPages([page]); } catch (failure) { error = failure; }
      patch = { error, status: error ? 'error' : source.output?.pageRanges[sourcePage] ? 'completed' : 'ready' };
    }
    publish({ sourcePage, outputPage: source.output?.pageRanges[sourcePage]?.first || 1, ...patch });
  }, [publish]);
  const selectOutputPage = useCallback(outputPage => {
    const ranges = latest.current.output?.pageRanges || {};
    const source = Object.entries(ranges).find(([, range]) => outputPage >= range.first && outputPage <= range.last);
    publish({ outputPage, ...(source ? { sourcePage: Number(source[0]) } : {}) });
  }, [publish]);
  useEffect(() => {
    alive.current = true;
    const current = job.current;
    return () => {
      alive.current = false;
      current.id++;
      current.controller.abort();
      current.cache.clear();
      current.completedPages.clear();
      void disposePdf(current.source).catch(() => {});
      void disposePdf(current.output).catch(() => {});
    };
  }, []);
  return { state, loadFile, selectModel, translate, cancel, retry: translate, selectSourcePage, selectOutputPage };
}
