import { useCallback, useEffect, useState } from 'react';
import PdfPane from './components/PdfPane.jsx';
import StatusBar from './components/StatusBar.jsx';
import { useTranslationJob } from './translation/useTranslationJob.js';
import { listModels } from './translation/client.js';

export default function App() {
  const { state, loadFile, selectModel, translate, cancel, retry, selectSourcePage, selectOutputPage } = useTranslationJob();
  const [models, setModels] = useState([]);
  const [modelError, setModelError] = useState('');
  const [modelLoading, setModelLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setModelLoading(true);
    setModelError('');
    listModels({ signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setModels(result);
      setModelLoading(false);
      const selected = result.find(model => /qwen/i.test(model.name)) || result[0];
      selectModel(selected?.name || '');
      if (!result.length) setModelError('No supported local text models found. Install a Chinese-capable model in Ollama, then refresh.');
    }).catch(error => {
      if (!controller.signal.aborted) {
        setModels([]);
        selectModel('');
        setModelLoading(false);
        setModelError(error.message);
      }
    });
    return () => controller.abort();
  }, [selectModel, refresh]);
  const busy = ['loading', 'translating', 'generating'].includes(state.status);
  const canTranslate = !!state.sourceDocument && !!state.model && !busy &&
    state.pages.find(page => page.sourcePage === state.sourcePage)?.kind !== 'needs-ocr';
  const hasPageTranslation = !!state.output?.pageRanges[state.sourcePage];
  const download = useCallback(() => {
    if (!state.output) return;
    const bytes = state.output.bytes.slice();
    const blob = new Blob([bytes.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.filename.replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'translation'}.zh-CN.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [state.output, state.filename]);
  const warnings = [...new Set([...state.pages.flatMap(page => page.warnings), ...(state.output?.warnings || [])])];
  return <main className="app">
    <header className="app-header">
      <div className="brand"><div className="brand-mark"><span /><span /></div>
        <div><h1>Parallel<span className="brand-dot">.</span></h1><p>READ ACROSS LANGUAGES</p></div></div>
      <div className="connection"><span className={`status-dot ${modelError ? 'warning' : ''}`} />
        {modelLoading ? 'Connecting to Ollama' : modelError ? 'Ollama needs attention' : 'Local Ollama connected'}
        <span className="private-tag">LOCAL FIRST</span></div>
    </header>
    <div className="intro"><div><span className="eyebrow">YOUR DOCUMENT. TWO PERSPECTIVES.</span>
      <h2>English to Chinese, side by side.</h2><p>Read the original. Understand the translation. Powered by your local model.</p></div>
      <span className="edition">PDF WORKSPACE / 01</span></div>
    <div className="toolbar">
      <label className="open-button">Open PDF<input className="sr-only" type="file" accept=".pdf,application/pdf"
        aria-label="Open PDF" onChange={event => {
          void loadFile(event.target.files?.[0]);
          event.target.value = '';
        }} /></label>
      <div className="file-name" title={state.filename}>{state.filename || 'No document selected'}</div>
      <div className="model-field"><label htmlFor="model">Local model</label>
        <select id="model" value={state.model} disabled={modelLoading || !models.length}
          onChange={event => selectModel(event.target.value)}>
          {!models.length && <option value="">{modelLoading ? 'Connecting...' : 'No local model'}</option>}
          {models.map(model => <option key={model.name} value={model.name}>{model.name}</option>)}
        </select></div>
      <button className="refresh-button" aria-label="Refresh local models" onClick={() => setRefresh(value => value + 1)} disabled={busy || modelLoading}>Refresh</button>
      <button className="primary-button" title={`Translate source page ${state.sourcePage}`}
        onClick={() => void translate()} disabled={!canTranslate}>Translate</button>
      {busy && <button className="secondary-button" onClick={cancel}>Cancel</button>}
      {(state.status === 'error' || state.status === 'cancelled') && canTranslate &&
        <button className="secondary-button" onClick={() => void retry()}>Retry</button>}
      <button className="download-button" onClick={download} disabled={!state.output || busy}>Download Chinese PDF</button>
    </div>
    {modelError && <div className="model-notice" role="status">{modelError}</div>}
    <StatusBar state={state} />
    <div className="panes">
      <PdfPane document={state.sourceDocument} pageNumber={state.sourcePage} label="English PDF"
        onPageChange={selectSourcePage} description="ORIGINAL DOCUMENT" />
      <PdfPane document={hasPageTranslation ? state.outputDocument : null}
        pageNumber={state.outputPage} label="Chinese PDF"
        onPageChange={selectOutputPage} description={hasPageTranslation
          ? `Translation of source page ${state.sourcePage}` : `Source page ${state.sourcePage} not translated`} />
    </div>
    <footer className="app-footer"><span>Original artwork with positioned Chinese text. Overflow uses continuation pages. Scanned and image-embedded text needs OCR.</span>
      <span>Keep Ollama cloud features disabled.</span></footer>
    {warnings.length > 0 && <div className="layout-warnings">{warnings.join(' ')}</div>}
  </main>;
}
