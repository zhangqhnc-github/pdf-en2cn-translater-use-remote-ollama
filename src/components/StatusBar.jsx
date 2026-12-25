export default function StatusBar({ state }) {
  const messages = {
    idle: 'Open a PDF to get started.',
    loading: 'Reading your PDF...',
    ready: `Ready to translate source page ${state.sourcePage}.`,
    translating: 'Translating with your local model...',
    generating: 'Building the Chinese PDF...',
    completed: `Page translation complete. ${Object.keys(state.output?.pageRanges || {}).length} of ${state.pages.length} source pages translated.`,
    cancelled: 'Translation cancelled. Retry to resume completed chunks.',
    error: 'Attention needed',
  };
  const progress = state.progress;
  return <div className="status-area">
    {state.error && <div role="alert" className="error-message">{state.error.message}</div>}
    <div className="status-line" role="status" aria-live="polite">
      <span className={`status-dot ${state.status === 'error' ? 'warning' : ''}`} />
      <span>{messages[state.status]}</span>
      {progress && <span className="progress-detail">
        {progress.sourcePage ? `Source page ${progress.sourcePage} of ${state.pages.length || '?'}` : ''}
        {progress.totalChunks > 0 ? ` / ${progress.completedChunks} of ${progress.totalChunks} chunks` : ''}
      </span>}
      <span className="local-note">On-device workflow. No document storage.</span>
    </div>
    {progress?.totalChunks > 0 && <progress max={progress.totalChunks} value={progress.completedChunks} aria-label="Translation progress" />}
  </div>;
}
