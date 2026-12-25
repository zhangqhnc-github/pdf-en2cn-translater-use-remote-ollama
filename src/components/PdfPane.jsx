import { useEffect, useRef, useState } from 'react';

export default function PdfPane({ document, pageNumber, label, onPageChange, description }) {
  const canvasRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState(false);
  useEffect(() => {
    if (!document) return;
    let cancelled = false;
    let renderTask;
    let canvas;
    setRendered(false);
    setError('');
    async function render() {
      try {
        const page = await document.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: zoom });
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas = window.document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width * ratio);
        canvas.height = Math.ceil(viewport.height * ratio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        canvas.setAttribute('aria-label', `${label} page ${pageNumber}`);
        canvas.setAttribute('role', 'img');
        renderTask = page.render({
          canvas, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        });
        await renderTask.promise;
        if (cancelled) return;
        canvas.dataset.rendered = 'true';
        canvasRef.current?.replaceChildren(canvas);
        setRendered(true);
      } catch (failure) {
        if (!cancelled && failure.name !== 'RenderingCancelledException') setError('This PDF page could not be rendered. Try another page or reopen the file.');
      }
    }
    void render();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    };
  }, [document, pageNumber, zoom, label]);
  useEffect(() => {
    if (!document) canvasRef.current?.replaceChildren();
  }, [document]);
  return <section className="pdf-pane" aria-label={label}>
    <div className="pane-title">
      <div><span className={`language-tag ${label === 'Chinese PDF' ? 'chinese' : ''}`}>{label === 'Chinese PDF' ? 'ZH' : 'EN'}</span>
        <h2>{label}</h2></div>
      <span className="pane-caption">{description}</span>
    </div>
    <div className="pane-controls">
      <div className="page-controls">
        <button aria-label={`${label} previous page`} disabled={!document || pageNumber <= 1} onClick={() => onPageChange(pageNumber - 1)}>&lt;</button>
        <label className="sr-only" htmlFor={`${label}-page`}>{label} page</label>
        <input id={`${label}-page`} type="number" min="1" max={document?.numPages || 1} value={pageNumber}
          disabled={!document} onChange={event => {
            const page = Number(event.target.value);
            if (Number.isInteger(page) && page >= 1 && page <= document.numPages) onPageChange(page);
          }} />
        <span>/ {document?.numPages || '--'}</span>
        <button aria-label={`${label} next page`} disabled={!document || pageNumber >= document.numPages} onClick={() => onPageChange(pageNumber + 1)}>&gt;</button>
      </div>
      <div className="zoom-controls">
        <button aria-label={`${label} zoom out`} disabled={!document || zoom <= .5} onClick={() => setZoom(value => Math.max(.5, value - .25))}>-</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button aria-label={`${label} zoom in`} disabled={!document || zoom >= 2} onClick={() => setZoom(value => Math.min(2, value + .25))}>+</button>
      </div>
    </div>
    <div className={`pdf-stage ${document ? 'has-document' : ''}`} aria-busy={!!document && !rendered && !error}>
      <div className="canvas-host" ref={canvasRef} />
      {error && <p role="alert" className="page-error">{error}</p>}
      {!document && <div className="empty-state">
        <div className="paper-icon"><span /><span /><span /></div>
        <h3>{label === 'English PDF' ? 'Your original, untouched.' : 'A new perspective.'}</h3>
        <p>{label === 'English PDF' ? 'Open an English PDF to start reading.' : 'Click Translate for the selected English page to see its Chinese translation here.'}</p>
        <small>{label === 'English PDF' ? 'Text-based PDFs / up to 25 MiB / no page-count limit' : 'Simplified Chinese / downloadable PDF'}</small>
      </div>}
    </div>
  </section>;
}
