import { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { downloadBlob } from '../lib/utils';
import { ErrorState, Spinner } from './ui';

/**
 * Loads a PDF as a Blob (so request headers apply), shows it in an iframe and offers
 * open/download fallbacks. Pass a `key` to remount when the document changes.
 */
export default function PdfViewer({ loadBlob, fileName = 'document.pdf', height = 480 }) {
  const [state, setState] = useState({ url: null, blob: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  const loaderRef = useRef(loadBlob);
  loaderRef.current = loadBlob;

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;
    const controller = new AbortController();
    setState({ url: null, blob: null, loading: true, error: null });

    loaderRef
      .current(controller.signal)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, blob, loading: false, error: null });
      })
      .catch((err) => {
        if (cancelled || (err && err.name === 'AbortError')) return;
        setState({ url: null, blob: null, loading: false, error: err.message || 'Could not load the PDF.' });
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt]);

  if (state.loading) return <Spinner label="Loading PDF…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;

  return (
    <div className="space-y-2">
      <iframe
        title={`PDF preview: ${fileName}`}
        src={state.url}
        className="w-full rounded-lg border border-slate-200 bg-slate-100"
        style={{ height }}
      />
      <div className="flex flex-wrap gap-2">
        <a href={state.url} target="_blank" rel="noopener noreferrer" className="btn-secondary">
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open in new tab
        </a>
        <button type="button" className="btn-secondary" onClick={() => downloadBlob(state.blob, fileName)}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Download
        </button>
      </div>
    </div>
  );
}